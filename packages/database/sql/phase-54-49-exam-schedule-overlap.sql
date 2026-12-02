-- Candidate migration only. Review and apply to a disposable PostgreSQL database first.
-- btree_gist supplies GiST equality operator classes for UUID scope columns.
-- Do not run this file against Neon Development or Production without separate approval.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE public.exam_schedule_slots
  ADD CONSTRAINT exam_schedule_slots_no_classroom_overlap
  EXCLUDE USING gist (
    school_id WITH =,
    academic_year_id WITH =,
    classroom_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  );
