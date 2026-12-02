-- Candidate SQL only. Do not run against Neon Development or Production.
-- Prerequisite: the reviewed Drizzle migration has created
-- exam_attempts.total_marks_snapshot and the versioned exam schema.
-- Apply only to a disposable PostgreSQL database after schema reconciliation.
--
-- Attempt quota rule for this candidate:
-- every created attempt consumes one quota slot, including a later-cancelled
-- attempt. Cancellation excludes an attempt from scoring, not from quota use.
-- Confirm this product rule before producing a production migration.
--
-- Lock order for start_exam_attempt:
--   school -> exam -> teacher assignment -> enrollment
--   -> student/teacher membership -> schedule slot -> exam settings
--   -> per-student advisory quota lock.
-- Schedule-slot writers lock the parent exam before changing a slot.
-- Candidate timing policy: duration starts when the attempt is created; a fixed
-- schedule slot gates when an attempt may start but does not shorten the
-- student's snapshotted duration. Availability windows remain a separate gate.

CREATE OR REPLACE FUNCTION app_private.guard_exam_attempt_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'in_progress' OR NEW.submitted_at IS NOT NULL
      OR NEW.earned_marks IS NOT NULL THEN
      RAISE EXCEPTION 'new exam attempts must start in_progress';
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.school_id,
    NEW.exam_id,
    NEW.academic_year_id,
    NEW.classroom_id,
    NEW.student_member_id,
    NEW.enrollment_id,
    NEW.attempt_number,
    NEW.total_marks_snapshot,
    NEW.duration_minutes_snapshot,
    NEW.expires_at,
    NEW.started_at,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.school_id,
    OLD.exam_id,
    OLD.academic_year_id,
    OLD.classroom_id,
    OLD.student_member_id,
    OLD.enrollment_id,
    OLD.attempt_number,
    OLD.total_marks_snapshot,
    OLD.duration_minutes_snapshot,
    OLD.expires_at,
    OLD.started_at,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'exam attempt identity and start snapshot are immutable';
  END IF;

  IF NEW.status = OLD.status THEN
    IF OLD.status = 'graded' THEN
      RAISE EXCEPTION 'graded exam attempts are immutable';
    END IF;
    IF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
      OR NEW.earned_marks IS DISTINCT FROM OLD.earned_marks THEN
      RAISE EXCEPTION 'attempt submission and grading fields require a state transition';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'in_progress'
    AND NEW.status IN ('submitted', 'expired', 'disconnected_submitted') THEN
    IF NEW.status = 'expired' AND (
      OLD.expires_at IS NULL OR clock_timestamp() < OLD.expires_at
    ) THEN
      RAISE EXCEPTION 'attempt cannot expire before its deadline';
    END IF;
    IF NEW.status IN ('submitted', 'disconnected_submitted')
      AND OLD.expires_at IS NOT NULL
      AND clock_timestamp() >= OLD.expires_at THEN
      RAISE EXCEPTION 'attempt deadline has passed; finalize it as expired';
    END IF;
    NEW.submitted_at := clock_timestamp();
    NEW.earned_marks := NULL;
  ELSIF OLD.status = 'in_progress' AND NEW.status = 'cancelled' THEN
    NEW.submitted_at := NULL;
    NEW.earned_marks := NULL;
  ELSIF OLD.status IN ('submitted', 'expired', 'disconnected_submitted')
    AND NEW.status = 'graded' THEN
    IF NEW.earned_marks IS NULL OR NEW.earned_marks < 0
      OR NEW.earned_marks > OLD.total_marks_snapshot THEN
      RAISE EXCEPTION 'graded attempt requires marks within its total marks snapshot';
    END IF;
    NEW.submitted_at := OLD.submitted_at;
  ELSE
    RAISE EXCEPTION 'invalid exam attempt transition: % -> %',
      OLD.status, NEW.status;
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_exam_attempt_transition
  ON public.exam_attempts;

CREATE TRIGGER trg_exam_attempt_transition
BEFORE INSERT OR UPDATE ON public.exam_attempts
FOR EACH ROW
EXECUTE FUNCTION app_private.guard_exam_attempt_transition();


CREATE OR REPLACE FUNCTION app_private.guard_exam_schedule_slot_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  target_school_id uuid;
  target_exam_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target_school_id := OLD.school_id;
    target_exam_id := OLD.exam_id;
  ELSE
    target_school_id := NEW.school_id;
    target_exam_id := NEW.exam_id;
  END IF;

  PERFORM 1
  FROM public.exams
  WHERE school_id = target_school_id
    AND id = target_exam_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'schedule slot exam does not exist';
  END IF;

  IF TG_OP = 'UPDATE'
    AND ROW(
      NEW.school_id,
      NEW.academic_year_id,
      NEW.classroom_id,
      NEW.exam_id,
      NEW.teacher_assignment_id
    ) IS DISTINCT FROM ROW(
      OLD.school_id,
      OLD.academic_year_id,
      OLD.classroom_id,
      OLD.exam_id,
      OLD.teacher_assignment_id
    ) THEN
    RAISE EXCEPTION 'schedule slot identity is immutable';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.exam_attempts
    WHERE school_id = target_school_id
      AND exam_id = target_exam_id
  ) THEN
    RAISE EXCEPTION 'exam schedule cannot change after an attempt exists';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_exam_schedule_slot_mutation
  ON public.exam_schedule_slots;

CREATE TRIGGER trg_exam_schedule_slot_mutation
BEFORE INSERT OR UPDATE OR DELETE ON public.exam_schedule_slots
FOR EACH ROW
EXECUTE FUNCTION app_private.guard_exam_schedule_slot_mutation();


CREATE OR REPLACE FUNCTION app_private.lock_exam_scoring_policy_after_first_attempt()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.scoring_policy IS DISTINCT FROM OLD.scoring_policy
    AND EXISTS (
      SELECT 1
      FROM public.exam_attempts AS attempt
      WHERE attempt.school_id = OLD.school_id
        AND attempt.exam_id = OLD.exam_id
    ) THEN
    RAISE EXCEPTION 'scoring policy is locked after the first exam attempt';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_exam_settings_scoring_policy_lock
  ON public.exam_settings;

CREATE TRIGGER trg_exam_settings_scoring_policy_lock
BEFORE UPDATE OF scoring_policy ON public.exam_settings
FOR EACH ROW
EXECUTE FUNCTION app_private.lock_exam_scoring_policy_after_first_attempt();


CREATE OR REPLACE FUNCTION app_private.start_exam_attempt(
  p_school_id uuid,
  p_exam_id uuid,
  p_enrollment_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_school_status text;
  v_exam public.exams%ROWTYPE;
  v_assignment public.teacher_assignments%ROWTYPE;
  v_enrollment public.student_enrollments%ROWTYPE;
  v_settings public.exam_settings%ROWTYPE;
  v_schedule public.exam_schedule_slots%ROWTYPE;
  v_has_schedule boolean := false;
  v_student_status text;
  v_teacher_status text;
  v_now timestamptz := clock_timestamp();
  v_expires_at timestamptz;
  v_duration_minutes_snapshot integer;
  v_attempt_count bigint;
  v_next_attempt_number integer;
  v_attempt_id uuid;
BEGIN
  SELECT status
  INTO v_school_status
  FROM public.schools
  WHERE id = p_school_id
  FOR SHARE;

  IF NOT FOUND OR v_school_status <> 'active' THEN
    RAISE EXCEPTION 'school is not active';
  END IF;

  SELECT *
  INTO v_exam
  FROM public.exams
  WHERE school_id = p_school_id
    AND id = p_exam_id
  FOR SHARE;

  IF NOT FOUND OR v_exam.status <> 'published' THEN
    RAISE EXCEPTION 'exam is not available for attempts';
  END IF;

  IF (v_exam.available_from IS NOT NULL AND v_now < v_exam.available_from)
    OR (v_exam.available_until IS NOT NULL AND v_now >= v_exam.available_until) THEN
    RAISE EXCEPTION 'exam is outside its availability window';
  END IF;

  SELECT *
  INTO v_assignment
  FROM public.teacher_assignments
  WHERE school_id = v_exam.school_id
    AND id = v_exam.teacher_assignment_id
  FOR SHARE;

  IF NOT FOUND OR v_assignment.status <> 'active' THEN
    RAISE EXCEPTION 'exam teacher assignment is not active';
  END IF;

  SELECT *
  INTO v_enrollment
  FROM public.student_enrollments
  WHERE school_id = p_school_id
    AND id = p_enrollment_id
  FOR SHARE;

  IF NOT FOUND OR v_enrollment.status <> 'active' THEN
    RAISE EXCEPTION 'student enrollment is not active';
  END IF;

  IF v_enrollment.academic_year_id <> v_assignment.academic_year_id
    OR v_enrollment.classroom_id <> v_assignment.classroom_id THEN
    RAISE EXCEPTION 'student enrollment does not match the exam classroom and year';
  END IF;

  SELECT status
  INTO v_student_status
  FROM public.school_members
  WHERE school_id = p_school_id
    AND id = v_enrollment.member_id
  FOR SHARE;

  IF NOT FOUND OR v_student_status <> 'active' THEN
    RAISE EXCEPTION 'student school membership is not active';
  END IF;

  PERFORM 1
  FROM public.school_member_roles
  WHERE school_id = p_school_id
    AND member_id = v_enrollment.member_id
    AND role = 'student'
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'attempt owner does not have the student role';
  END IF;

  SELECT status
  INTO v_teacher_status
  FROM public.school_members
  WHERE school_id = p_school_id
    AND id = v_assignment.teacher_member_id
  FOR SHARE;

  IF NOT FOUND OR v_teacher_status <> 'active' THEN
    RAISE EXCEPTION 'exam teacher membership is not active';
  END IF;

  PERFORM 1
  FROM public.school_member_roles
  WHERE school_id = p_school_id
    AND member_id = v_assignment.teacher_member_id
    AND role = 'teacher'
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'exam teacher does not have the teacher role';
  END IF;

  -- A fixed classroom slot, when present, is an additional start-time gate.
  -- Availability windows alone do not reserve classroom timetable time.
  SELECT *
  INTO v_schedule
  FROM public.exam_schedule_slots
  WHERE school_id = p_school_id
    AND exam_id = p_exam_id
  FOR SHARE;
  v_has_schedule := FOUND;

  IF v_has_schedule AND NOT (
    v_schedule.starts_at <= v_now AND v_now < v_schedule.ends_at
  ) THEN
    RAISE EXCEPTION 'exam is outside its fixed classroom schedule slot';
  END IF;

  SELECT *
  INTO v_settings
  FROM public.exam_settings
  WHERE school_id = p_school_id
    AND exam_id = p_exam_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'exam settings are missing';
  END IF;


  -- Serialize quota checks for this exact school/exam/student tuple.
  -- Hash collisions only serialize unrelated students; they cannot bypass quota.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_school_id::text || ':' || p_exam_id::text || ':' ||
      v_enrollment.member_id::text,
      0
    )
  );

  -- The attempt clock starts only after all blocking locks have been acquired.
  -- Recheck time windows now so lock waits cannot start an already-closed exam.
  v_now := clock_timestamp();
  IF (v_exam.available_from IS NOT NULL AND v_now < v_exam.available_from)
    OR (v_exam.available_until IS NOT NULL AND v_now >= v_exam.available_until) THEN
    RAISE EXCEPTION 'exam is outside its availability window';
  END IF;
  IF v_has_schedule AND NOT (
    v_schedule.starts_at <= v_now AND v_now < v_schedule.ends_at
  ) THEN
    RAISE EXCEPTION 'exam is outside its fixed classroom schedule slot';
  END IF;

  SELECT count(*), COALESCE(max(attempt_number), 0) + 1
  INTO v_attempt_count, v_next_attempt_number
  FROM public.exam_attempts
  WHERE school_id = p_school_id
    AND exam_id = p_exam_id
    AND student_member_id = v_enrollment.member_id;

  IF v_settings.attempt_limit_mode = 'finite'
    AND v_attempt_count >= v_settings.max_attempts THEN
    RAISE EXCEPTION 'exam attempt limit has been reached';
  END IF;

  IF v_exam.duration_mode = 'timed' THEN
    IF v_exam.duration_minutes IS NULL OR v_exam.duration_minutes NOT BETWEEN 1 AND 600 THEN
      RAISE EXCEPTION 'timed exam duration is invalid';
    END IF;
    v_duration_minutes_snapshot := v_exam.duration_minutes;
    v_expires_at := v_now + make_interval(mins => v_duration_minutes_snapshot);
  ELSIF v_exam.duration_mode = 'untimed' AND v_exam.duration_minutes IS NULL THEN
    v_duration_minutes_snapshot := NULL;
    v_expires_at := NULL;
  ELSE
    RAISE EXCEPTION 'exam duration configuration is invalid';
  END IF;

  INSERT INTO public.exam_attempts (
    school_id,
    exam_id,
    academic_year_id,
    classroom_id,
    student_member_id,
    enrollment_id,
    attempt_number,
    total_marks_snapshot,
    duration_minutes_snapshot,
    expires_at,
    started_at,
    status
  )
  VALUES (
    p_school_id,
    p_exam_id,
    v_enrollment.academic_year_id,
    v_enrollment.classroom_id,
    v_enrollment.member_id,
    v_enrollment.id,
    v_next_attempt_number,
    v_exam.total_marks,
    v_duration_minutes_snapshot,
    v_expires_at,
    v_now,
    'in_progress'
  )
  RETURNING id INTO v_attempt_id;

  RETURN v_attempt_id;
END;
$$;


CREATE OR REPLACE FUNCTION app_private.transition_exam_attempt(
  p_school_id uuid,
  p_attempt_id uuid,
  p_target_status text,
  p_earned_marks numeric DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_target_status NOT IN (
    'submitted',
    'expired',
    'disconnected_submitted',
    'cancelled',
    'graded'
  ) THEN
    RAISE EXCEPTION 'unsupported target exam attempt status';
  END IF;

  IF p_target_status = 'graded' AND p_earned_marks IS NULL THEN
    RAISE EXCEPTION 'graded attempt requires an earned marks value';
  END IF;

  IF p_target_status <> 'graded' AND p_earned_marks IS NOT NULL THEN
    RAISE EXCEPTION 'earned marks may only be set when grading an attempt';
  END IF;

  UPDATE public.exam_attempts
  SET status = p_target_status,
      earned_marks = p_earned_marks
  WHERE school_id = p_school_id
    AND id = p_attempt_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'exam attempt was not found in the requested school';
  END IF;
END;
$$;

-- Important privilege gate, intentionally not guessed in this candidate file:
-- only the trusted API/worker execution roles may execute start_exam_attempt
-- and transition_exam_attempt or directly update attempt lifecycle columns.
-- Final EXECUTE/UPDATE grants must be reviewed against the approved role model.
-- These invoker functions do not grant authority by themselves.
