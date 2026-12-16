import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("exam attempt lifecycle SQL contract", () => {
  const schemaName = `exam_lifecycle_${randomUUID().replaceAll("-", "")}`;
  let client: ReturnType<typeof postgres> | undefined;
  let observer: ReturnType<typeof postgres> | undefined;
  let starter: ReturnType<typeof postgres> | undefined;
  let contender: ReturnType<typeof postgres> | undefined;

  const db = () => {
    if (!client) throw new Error("Lifecycle test database is unavailable.");
    return client;
  };
  const observerDb = () => {
    if (!observer) throw new Error("Observer connection is unavailable.");
    return observer;
  };
  const starterDb = () => {
    if (!starter) throw new Error("Starter connection is unavailable.");
    return starter;
  };
  const contenderDb = () => {
    if (!contender) throw new Error("Contender connection is unavailable.");
    return contender;
  };

  const ids = {
    school: "91000000-0000-4000-8000-000000000001",
    exam: "92000000-0000-4000-8000-000000000001",
    assignment: "93000000-0000-4000-8000-000000000001",
    teacher: "94000000-0000-4000-8000-000000000001",
    student: "95000000-0000-4000-8000-000000000001",
    enrollment: "96000000-0000-4000-8000-000000000001",
    year: "97000000-0000-4000-8000-000000000001",
    classroom: "98000000-0000-4000-8000-000000000001",
  };

  const callStart = (
    connection: ReturnType<typeof postgres>,
    enrollmentId: string,
  ) =>
    connection.unsafe(
      `SELECT ${schemaName}_private.start_exam_attempt($1, $2, $3) AS attempt_id`,
      [ids.school, ids.exam, enrollmentId],
    );

  const waitForQuotaLock = async () => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const rows = await observerDb()`
        SELECT 1
        FROM pg_stat_activity
        WHERE application_name = 'exam_lifecycle_contender'
          AND wait_event_type = 'Lock'
          AND state = 'active'
      `;
      if (rows.length > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    const activity = await observerDb()`
      SELECT application_name, state, wait_event_type, query
      FROM pg_stat_activity
      WHERE application_name = 'exam_lifecycle_contender'
    `;
    throw new Error(`Quota lock wait timeout: ${JSON.stringify(activity)}`);
  };

  const deferred = () => {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  };

  beforeAll(async () => {
    client = postgres(databaseUrl!, {
      max: 1,
      connect_timeout: 5,
      idle_timeout: 0,
      prepare: false,
    });

    await db().unsafe(`CREATE SCHEMA ${schemaName}`);
    await db().unsafe(`
      CREATE TABLE ${schemaName}.schools (
        id uuid PRIMARY KEY,
        status text NOT NULL
      );
      CREATE TABLE ${schemaName}.exams (
        id uuid PRIMARY KEY,
        school_id uuid NOT NULL,
        teacher_assignment_id uuid NOT NULL,
        status text NOT NULL,
        total_marks numeric NOT NULL,
        duration_mode text NOT NULL DEFAULT 'timed',
        duration_minutes integer,
        available_from timestamptz,
        available_until timestamptz
      );
      CREATE TABLE ${schemaName}.teacher_assignments (
        id uuid PRIMARY KEY,
        school_id uuid NOT NULL,
        academic_year_id uuid NOT NULL,
        classroom_id uuid NOT NULL,
        teacher_member_id uuid NOT NULL,
        status text NOT NULL
      );
      CREATE TABLE ${schemaName}.student_enrollments (
        id uuid PRIMARY KEY,
        school_id uuid NOT NULL,
        academic_year_id uuid NOT NULL,
        classroom_id uuid NOT NULL,
        member_id uuid NOT NULL,
        status text NOT NULL
      );
      CREATE TABLE ${schemaName}.school_members (
        id uuid NOT NULL,
        school_id uuid NOT NULL,
        status text NOT NULL,
        PRIMARY KEY (school_id, id)
      );
      CREATE TABLE ${schemaName}.school_member_roles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        school_id uuid NOT NULL,
        member_id uuid NOT NULL,
        role text NOT NULL
      );
      CREATE TABLE ${schemaName}.exam_settings (
        school_id uuid NOT NULL,
        exam_id uuid NOT NULL,
        attempt_limit_mode text NOT NULL,
        max_attempts integer,
        scoring_policy text NOT NULL,
        PRIMARY KEY (school_id, exam_id)
      );
      CREATE TABLE ${schemaName}.exam_schedule_slots (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        school_id uuid NOT NULL,
        academic_year_id uuid NOT NULL,
        classroom_id uuid NOT NULL,
        exam_id uuid NOT NULL,
        teacher_assignment_id uuid NOT NULL,
        starts_at timestamptz NOT NULL,
        ends_at timestamptz NOT NULL,
        CHECK (ends_at > starts_at)
      );
      CREATE TABLE ${schemaName}.exam_attempts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        school_id uuid NOT NULL,
        exam_id uuid NOT NULL,
        academic_year_id uuid NOT NULL,
        classroom_id uuid NOT NULL,
        student_member_id uuid NOT NULL,
        enrollment_id uuid NOT NULL,
        attempt_number integer NOT NULL,
        total_marks_snapshot numeric NOT NULL CHECK (total_marks_snapshot > 0),
        duration_minutes_snapshot integer,
        expires_at timestamptz,
        status text NOT NULL DEFAULT 'in_progress',
        started_at timestamptz NOT NULL DEFAULT now(),
        submitted_at timestamptz,
        earned_marks numeric,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CHECK (attempt_number > 0),
        CHECK (
          (duration_minutes_snapshot IS NULL AND expires_at IS NULL) OR
          (duration_minutes_snapshot BETWEEN 1 AND 600 AND
           expires_at = started_at + make_interval(mins => duration_minutes_snapshot))
        ),
        CHECK (
          earned_marks IS NULL OR
          (earned_marks >= 0 AND earned_marks <= total_marks_snapshot)
        ),
        CHECK (
          (status = 'graded' AND earned_marks IS NOT NULL) OR
          (status <> 'graded' AND earned_marks IS NULL)
        ),
        CHECK (
          (status = 'in_progress' AND submitted_at IS NULL) OR
          (status IN (
            'submitted', 'graded', 'expired', 'disconnected_submitted'
          ) AND submitted_at IS NOT NULL) OR
          (status = 'cancelled' AND submitted_at IS NULL)
        ),
        UNIQUE (school_id, exam_id, student_member_id, attempt_number)
      );
      CREATE SCHEMA ${schemaName}_private;
    `);

    const candidateSql = await readFile(
      new URL(
        "../../sql/phase-54-49-exam-attempt-lifecycle.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const scopedSql = candidateSql
      .replaceAll("public.", `${schemaName}.`)
      .replaceAll("app_private.", `${schemaName}_private.`)
      .replaceAll(
        `pg_catalog, ${schemaName}, app_private`,
        `pg_catalog, ${schemaName}, ${schemaName}_private`,
      );
    await db().unsafe(scopedSql);

    await db().unsafe(
      `INSERT INTO ${schemaName}.schools (id, status)
       VALUES ($1, 'active')`,
      [ids.school],
    );
    await db().unsafe(
      `INSERT INTO ${schemaName}.exams
        (id, school_id, teacher_assignment_id, status, total_marks, duration_mode, duration_minutes)
       VALUES ($1, $2, $3, 'published', 20, 'timed', 30)`,
      [ids.exam, ids.school, ids.assignment],
    );
    await db().unsafe(
      `INSERT INTO ${schemaName}.teacher_assignments
        (
          id,
          school_id,
          academic_year_id,
          classroom_id,
          teacher_member_id,
          status
        )
       VALUES ($1, $2, $3, $4, $5, 'active')`,
      [ids.assignment, ids.school, ids.year, ids.classroom, ids.teacher],
    );
    await db().unsafe(
      `INSERT INTO ${schemaName}.student_enrollments
        (id, school_id, academic_year_id, classroom_id, member_id, status)
       VALUES ($1, $2, $3, $4, $5, 'active')`,
      [ids.enrollment, ids.school, ids.year, ids.classroom, ids.student],
    );
    await db().unsafe(
      `INSERT INTO ${schemaName}.school_members
        (id, school_id, status) VALUES
        ($1, $3, 'active'), ($2, $3, 'active')`,
      [ids.student, ids.teacher, ids.school],
    );
    await db().unsafe(
      `INSERT INTO ${schemaName}.school_member_roles
        (school_id, member_id, role) VALUES
        ($1, $2, 'student'), ($1, $3, 'teacher')`,
      [ids.school, ids.student, ids.teacher],
    );
    await db().unsafe(
      `INSERT INTO ${schemaName}.exam_settings
        (school_id, exam_id, attempt_limit_mode, max_attempts, scoring_policy)
       VALUES ($1, $2, 'finite', 1, 'latest')`,
      [ids.school, ids.exam],
    );
  });

  beforeEach(async () => {
    await db().unsafe(`TRUNCATE TABLE ${schemaName}.exam_attempts`);
    await db().unsafe(
      `UPDATE ${schemaName}.schools SET status = 'active' WHERE id = $1`,
      [ids.school],
    );
    await db().unsafe(
      `UPDATE ${schemaName}.exam_settings
       SET scoring_policy = 'latest'
       WHERE school_id = $1 AND exam_id = $2`,
      [ids.school, ids.exam],
    );
    await db().unsafe(
      `UPDATE ${schemaName}.exams
       SET duration_mode = 'timed', duration_minutes = 30
       WHERE school_id = $1 AND id = $2`,
      [ids.school, ids.exam],
    );
  });

  afterAll(async () => {
    for (const connection of [starter, contender, observer]) {
      if (connection) await connection.end({ timeout: 5 });
    }
    if (client) {
      await client.unsafe(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
      await client.unsafe(
        `DROP SCHEMA IF EXISTS ${schemaName}_private CASCADE`,
      );
      await client.end({ timeout: 5 });
    }
  });

  it("creates an attempt from an active enrollment and snapshots total marks", async () => {
    const rows = await callStart(db(), ids.enrollment);
    const attemptId = rows[0]?.attempt_id;
    const attempts = await db().unsafe(
      `SELECT status, attempt_number, total_marks_snapshot
       FROM ${schemaName}.exam_attempts WHERE id = $1`,
      [attemptId],
    );
    expect(attempts[0]).toMatchObject({
      status: "in_progress",
      attempt_number: 1,
      total_marks_snapshot: "20",
    });
  });

  it("snapshots the timed duration and deadline for each attempt", async () => {
    const rows = await callStart(db(), ids.enrollment);
    const attemptId = rows[0]?.attempt_id;
    const attempts = await db().unsafe(
      `SELECT duration_minutes_snapshot, started_at, expires_at
       FROM ${schemaName}.exam_attempts WHERE id = $1`,
      [attemptId],
    );
    expect(attempts[0]?.duration_minutes_snapshot).toBe(30);
    const startedAt = new Date(attempts[0]!.started_at).getTime();
    const expiresAt = new Date(attempts[0]!.expires_at).getTime();
    expect(expiresAt - startedAt).toBe(30 * 60 * 1000);
  });

  it("keeps untimed attempts without an artificial expiry", async () => {
    await db().unsafe(
      `UPDATE ${schemaName}.exams SET duration_mode = 'untimed', duration_minutes = NULL
       WHERE school_id = $1 AND id = $2`,
      [ids.school, ids.exam],
    );
    const rows = await callStart(db(), ids.enrollment);
    const attemptId = rows[0]?.attempt_id;
    const attempts = await db().unsafe(
      `SELECT duration_minutes_snapshot, expires_at
       FROM ${schemaName}.exam_attempts WHERE id = $1`,
      [attemptId],
    );
    expect(attempts[0]).toMatchObject({
      duration_minutes_snapshot: null,
      expires_at: null,
    });
  });

  it("prevents changes to a snapshotted attempt deadline", async () => {
    const rows = await callStart(db(), ids.enrollment);
    const attemptId = rows[0]?.attempt_id;
    await expect(
      db().unsafe(
        `UPDATE ${schemaName}.exam_attempts
         SET expires_at = expires_at + interval '1 minute'
         WHERE id = $1`,
        [attemptId],
      ),
    ).rejects.toThrow(/identity and start snapshot are immutable/);
  });
  it("rejects early expiry and expires a timed attempt at its deadline", async () => {
    await db().unsafe(
      `UPDATE ${schemaName}.exams SET duration_minutes = 1
       WHERE school_id = $1 AND id = $2`,
      [ids.school, ids.exam],
    );
    const rows = await callStart(db(), ids.enrollment);
    const attemptId = rows[0]?.attempt_id;
    await expect(
      db().unsafe(
        `UPDATE ${schemaName}.exam_attempts SET status = 'expired' WHERE id = $1`,
        [attemptId],
      ),
    ).rejects.toThrow(/attempt cannot expire before its deadline/);
    await db().unsafe(
      `ALTER TABLE ${schemaName}.exam_attempts
       DISABLE TRIGGER trg_exam_attempt_transition`,
    );
    await db().unsafe(
      `UPDATE ${schemaName}.exam_attempts
       SET started_at = started_at - interval '61 seconds',
           expires_at = expires_at - interval '61 seconds'
       WHERE id = $1`,
      [attemptId],
    );
    await db().unsafe(
      `ALTER TABLE ${schemaName}.exam_attempts
       ENABLE TRIGGER trg_exam_attempt_transition`,
    );
    await db().unsafe(
      `UPDATE ${schemaName}.exam_attempts SET status = 'expired' WHERE id = $1`,
      [attemptId],
    );
    const attempts = await db().unsafe(
      `SELECT status, submitted_at FROM ${schemaName}.exam_attempts WHERE id = $1`,
      [attemptId],
    );
    expect(attempts[0]?.status).toBe("expired");
    expect(attempts[0]?.submitted_at).toBeTruthy();
  });
  it("rejects attempts when the school is suspended", async () => {
    await db().unsafe(
      `UPDATE ${schemaName}.schools SET status = 'suspended' WHERE id = $1`,
      [ids.school],
    );
    await expect(callStart(db(), ids.enrollment)).rejects.toThrow(
      /school is not active/,
    );
  });

  it("rejects an inactive enrollment", async () => {
    const inactiveEnrollment = "96000000-0000-4000-8000-000000000002";
    await db().unsafe(
      `INSERT INTO ${schemaName}.student_enrollments
        (id, school_id, academic_year_id, classroom_id, member_id, status)
       VALUES ($1, $2, $3, $4, $5, 'withdrawn')`,
      [inactiveEnrollment, ids.school, ids.year, ids.classroom, ids.student],
    );
    await expect(callStart(db(), inactiveEnrollment)).rejects.toThrow(
      /enrollment is not active/,
    );
  });

  it("locks scoring policy after the first attempt", async () => {
    await callStart(db(), ids.enrollment);
    await expect(
      db().unsafe(
        `UPDATE ${schemaName}.exam_settings
         SET scoring_policy = 'highest'
         WHERE school_id = $1 AND exam_id = $2`,
        [ids.school, ids.exam],
      ),
    ).rejects.toThrow(/locked after the first exam attempt/);
  });

  it("allows a scoring policy change before any attempt exists", async () => {
    await db().unsafe(
      `UPDATE ${schemaName}.exam_settings
       SET scoring_policy = 'average'
       WHERE school_id = $1 AND exam_id = $2`,
      [ids.school, ids.exam],
    );
    const rows = await db().unsafe(
      `SELECT scoring_policy FROM ${schemaName}.exam_settings
       WHERE school_id = $1 AND exam_id = $2`,
      [ids.school, ids.exam],
    );
    expect(rows[0]?.scoring_policy).toBe("average");
  });

  it("enforces legal transitions and immutable graded results", async () => {
    const rows = await callStart(db(), ids.enrollment);
    const attemptId = rows[0]?.attempt_id as string;

    await expect(
      db().unsafe(
        `UPDATE ${schemaName}.exam_attempts
         SET status = 'graded', earned_marks = 10 WHERE id = $1`,
        [attemptId],
      ),
    ).rejects.toThrow(/invalid exam attempt transition/);

    await db().unsafe(
      `UPDATE ${schemaName}.exam_attempts
       SET status = 'submitted' WHERE id = $1`,
      [attemptId],
    );
    const submitted = await db().unsafe(
      `SELECT submitted_at FROM ${schemaName}.exam_attempts WHERE id = $1`,
      [attemptId],
    );
    expect(submitted[0]?.submitted_at).toBeTruthy();

    await db().unsafe(
      `UPDATE ${schemaName}.exam_attempts
       SET status = 'graded', earned_marks = 15 WHERE id = $1`,
      [attemptId],
    );
    await expect(
      db().unsafe(
        `UPDATE ${schemaName}.exam_attempts
         SET earned_marks = 18 WHERE id = $1`,
        [attemptId],
      ),
    ).rejects.toThrow(/graded exam attempts are immutable/);
  });

  it("counts cancelled attempts against the configured quota", async () => {
    const rows = await callStart(db(), ids.enrollment);
    const attemptId = rows[0]?.attempt_id as string;
    await db().unsafe(
      `UPDATE ${schemaName}.exam_attempts
       SET status = 'cancelled' WHERE id = $1`,
      [attemptId],
    );
    await expect(callStart(db(), ids.enrollment)).rejects.toThrow(
      /attempt limit has been reached/,
    );
  });

  it("serializes concurrent starts for the same student and exam", async () => {
    const secondStudent = "95000000-0000-4000-8000-000000000002";
    const secondEnrollment = "96000000-0000-4000-8000-000000000003";
    await db().unsafe(
      `INSERT INTO ${schemaName}.school_members
        (id, school_id, status) VALUES ($1, $2, 'active')`,
      [secondStudent, ids.school],
    );
    await db().unsafe(
      `INSERT INTO ${schemaName}.school_member_roles
        (school_id, member_id, role) VALUES ($1, $2, 'student')`,
      [ids.school, secondStudent],
    );
    await db().unsafe(
      `INSERT INTO ${schemaName}.student_enrollments
        (id, school_id, academic_year_id, classroom_id, member_id, status)
       VALUES ($1, $2, $3, $4, $5, 'active')`,
      [secondEnrollment, ids.school, ids.year, ids.classroom, secondStudent],
    );

    observer = postgres(databaseUrl!, {
      max: 1,
      connect_timeout: 5,
      idle_timeout: 0,
      prepare: false,
    });
    starter = postgres(databaseUrl!, {
      max: 1,
      connect_timeout: 5,
      idle_timeout: 0,
      prepare: false,
    });
    contender = postgres(databaseUrl!, {
      max: 1,
      connect_timeout: 5,
      idle_timeout: 0,
      prepare: false,
    });
    await contenderDb().unsafe(
      "SET application_name = 'exam_lifecycle_contender'",
    );

    const started = deferred();
    const allowCommit = deferred();
    const first = starterDb().begin(async (tx) => {
      await tx.unsafe(
        `SELECT ${schemaName}_private.start_exam_attempt($1, $2, $3)`,
        [ids.school, ids.exam, secondEnrollment],
      );
      started.resolve();
      await allowCommit.promise;
    });

    await started.promise;
    const second = expect(
      callStart(contenderDb(), secondEnrollment),
    ).rejects.toThrow(/attempt limit has been reached/);
    await waitForQuotaLock();
    allowCommit.resolve();
    await first;
    await second;
  });
});
