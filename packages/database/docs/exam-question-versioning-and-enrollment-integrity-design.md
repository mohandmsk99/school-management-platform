# Exam Question Versioning and Enrollment Integrity Design

Status: proposed relational design; not executable DDL, not a migration, and not approval to modify shared Neon.

Review ref: `review/phase-54-49-exam-answer-reconciliation`.

## 1. Design goals

This design closes two integrity gaps identified in the live schema and current Drizzle declarations:

1. Preserve the exact question and option content a student saw, including the correct-answer key used for grading.
2. Prove that an exam attempt is for an enrollment in the exact school, classroom, and academic year targeted by the exam's teacher assignment.

The design must preserve school isolation through composite keys. A UUID alone is not a tenant or classroom authorization boundary.

## 2. Exam classroom and academic-year identity

Current `exams` stores `teacher_assignment_id`, but does not copy the assignment's classroom and academic year into the exam row. The application can join through the assignment, but a direct composite FK from an attempt to an enrollment needs a stable, explicit identity.

Recommended target columns on `exams`:

- `school_id`
- `teacher_assignment_id`
- `academic_year_id`
- `classroom_id`

Add a composite unique key on `teacher_assignments(school_id, academic_year_id, classroom_id, id)` if not already present, then a composite FK from the exam to that exact assignment identity. This prevents an exam's denormalized class/year from disagreeing with its teacher assignment.

Do not treat copying the values as authorization. The FK guarantees relationship consistency; transaction-level checks still verify assignment and membership status.

## 3. Enrollment-bound attempt model

### 3.1 Required identity

The target attempt should retain:

- `school_id`
- `exam_id`
- `student_member_id`
- `enrollment_id`
- `academic_year_id`
- `classroom_id`

A composite unique key on `student_enrollments(school_id, academic_year_id, classroom_id, member_id, id)` allows the attempt to reference the exact enrollment using all five identity columns.

Add a composite unique key on `exams(school_id, id, academic_year_id, classroom_id)`. Then define two composite foreign keys from the attempt:

1. `(school_id, exam_id, academic_year_id, classroom_id)` → `exams(school_id, id, academic_year_id, classroom_id)`.
2. `(school_id, academic_year_id, classroom_id, student_member_id, enrollment_id)` → `student_enrollments(school_id, academic_year_id, classroom_id, member_id, id)`.

This structurally proves that the attempt's enrollment is for the same school, classroom, and academic year as its exam, and that the enrollment belongs to the attempt's student member.

Keep the existing membership FK if useful for direct member identity, though it may be redundant when the enrollment FK and enrollment-to-membership FK are both present. Avoid redundant constraints unless they improve clarity or query behavior.

### 3.2 Mutable eligibility checks

Composite FKs do not prove that an enrollment or membership is currently active. Attempt creation must execute a transaction that:

1. Locks or serializes the exam and relevant teacher-assignment row.
2. Confirms exam is published and within its availability/schedule window.
3. Confirms school and academic year are active/eligible under platform policy.
4. Confirms student membership and student role are active.
5. Confirms enrollment status is active and references the exact class/year.
6. Confirms teacher assignment is active and belongs to the exam's class/year.
7. Confirms current session and authorization.
8. Counts eligible attempts under a serialization strategy and enforces finite/unlimited mode.
9. Inserts the attempt with the exact enrollment identity.

Define lock ordering consistently to avoid deadlocks. Recheck authorization on each protected operation, not only at attempt creation. A later enrollment deactivation must prevent new protected actions according to policy; it must not rewrite historical attempt identity.

### 3.3 Historical enrollment retention

Do not cascade-delete enrollments referenced by attempts. Use RESTRICT/NO ACTION and retain withdrawn/completed enrollment rows as historical identity. Status changes affect future eligibility, not the immutable fact that a historical attempt was made under that enrollment.

## 4. Question versioning model

### 4.1 Separate logical question from immutable version

Recommended tables:

**`exam_questions` — logical question placement**

- `id`, `school_id`, `exam_id`, `question_order`, lifecycle metadata.
- Represents the question slot in an exam, not mutable student-facing content.
- Composite unique key `(school_id, exam_id, id)`.
- Order uniqueness within an exam.
- A logical question may have multiple immutable versions.

**`exam_question_versions` — immutable content version**

- `id`, `school_id`, `exam_id`, `question_id`, `version_number`.
- `question_text`, `question_type`, `marks`, publication state/timestamps, created-by membership.
- Composite FK `(school_id, exam_id, question_id)` → logical question.
- Unique `(school_id, question_id, version_number)`.
- Unique identity `(school_id, question_id, id)` for dependent FKs.
- Published versions are immutable; draft versions may be edited before publication.
- Published state transition validates option cardinality in a serialized transaction.

**`exam_question_version_options` — options belonging to a version**

- `id`, `school_id`, `question_id`, `question_version_id`, `option_text`, `is_correct`, `option_order`.
- Composite FK to exact question version.
- Unique option order within a version.
- Composite unique `(school_id, question_version_id, id)`.
- Options of a published version are immutable.

Do not keep an independently editable option set on the logical question. The version owns the full prompt/type/marks/option set and answer key.

### 4.2 Version publication

Publication is one transaction:

1. Lock the logical question row.
2. Lock its draft version and option rows in a deterministic order.
3. Validate non-empty prompt and positive marks.
4. For MCQ: at least two options and exactly one correct option.
5. For true/false: exactly two controlled options and exactly one correct option.
6. Validate unique positive option order and non-empty option text.
7. Mark the version published and record publisher/time.
8. Commit atomically.

A normal CHECK cannot count sibling rows. A deferred constraint trigger is an alternative only if it proves equivalent serialization and race safety. A simple pre-check outside the publication transaction is insufficient.

After publication, database privileges/triggers and service authorization should reject UPDATE/DELETE of version content. If a correction is needed, create a new version. Do not delete old versions while attempts reference them.

## 5. Attempt question presentation snapshot

Introduce `exam_attempt_questions` as the per-attempt presentation/marking binding:

- `id`
- `school_id`, `exam_id`, `attempt_id`
- `question_id`, `question_version_id`
- `presented_order`
- `max_marks_snapshot` (or derive from immutable version; storing a snapshot may aid audit)
- timestamps

Composite FKs must prove:

- attempt belongs to the exam and school;
- question belongs to the same exam and school;
- selected version belongs to that exact logical question and exam.

Unique one row per logical question per attempt; unique presented order per attempt.

Create these rows when the attempt begins, in the same transaction as attempt creation, so later version publication cannot change what the attempt sees.

## 6. Answer linkage

Change `student_answers` to reference `exam_attempt_questions`, not a mutable logical question alone.

Recommended columns:

- `school_id`, `attempt_id`, `exam_id`, `attempt_question_id`
- `question_id`, `question_version_id`, `selected_option_id`
- correctness/awarded marks and server timestamps

The preferred FK path is:

1. Answer references the exact attempt-question snapshot.
2. Selected option references `(school_id, question_version_id, option_id)` in the immutable version-option table.
3. Unique answer per `(school_id, attempt_id, attempt_question_id)`.

This guarantees the selected option belongs to the exact question version shown in that attempt. The answer should not accept a free-text field in the approved first-release product.

Avoid denormalizing the same IDs unless the composite FK needs them; if duplicated, every duplicate must be covered by a composite FK or consistency constraint.

## 7. Deletion, retention, and privacy

- Attempts and submitted answers are historical educational records; do not cascade-delete them when a teacher edits or archives an exam.
- Published question versions referenced by attempts are retained.
- Deleting an unreferenced draft may be allowed through an authorized service path.
- Archiving is preferred over deletion for exams with attempts.
- Define a separate privacy/retention policy for personal data; do not solve it by breaking historical foreign-key integrity.
- Audit who published a version, who created an attempt, and any authorized cancellation or administrative correction.

## 8. Migration and rollout order

This is a new target design, not an instruction to migrate either shared branch.

1. Confirm exact live schemas and dependencies on the target branch used for migration testing.
2. Add exam class/year identity and supporting composite unique keys.
3. Add enrollment identity unique key and nullable attempt enrollment columns.
4. Backfill only if records exist; current inspected exam tables had zero rows, but re-check immediately before any future migration.
5. Validate all attempt-to-exam and attempt-to-enrollment relationships.
6. Add version tables and immutable publication path.
7. Add attempt-question snapshot table and backfill only under an approved deterministic rule.
8. Add answer FKs to attempt-question snapshot and version options.
9. Switch service reads/writes to immutable versions.
10. Add constraints as validated constraints only after data checks.
11. Remove obsolete mutable question/option paths only after dependency and consumer review.
12. Run all acceptance and concurrency tests on a disposable PostgreSQL database.

Do not create a migration against Development or Production as the first test.

## 9. Required acceptance tests

- Attempt with correct active enrollment for same class/year succeeds.
- Attempt with enrollment from another school, class, or academic year fails at the FK boundary.
- Attempt with enrollment belonging to a different member fails.
- Inactive/withdrawn enrollment blocks new attempts through service transaction.
- Deactivation racing with attempt creation has deterministic serialized behavior.
- Exam denormalized class/year cannot disagree with its teacher assignment.
- Published version with valid MCQ/true-false options succeeds.
- Zero or multiple correct options fail publication.
- Concurrent option mutation and publication cannot create invalid published version.
- UPDATE/DELETE of published version and its options is rejected.
- New revision does not change content or scoring for an existing attempt.
- Attempt question snapshot points to exact immutable version.
- Answer option from another version/question is rejected.
- Duplicate answer for the same attempt-question is rejected.
- Deleting an enrollment/version referenced by historical attempts is rejected.

## 10. Open implementation choices

Before executable DDL, resolve:

1. Whether the logical question table remains named `exam_questions` or is renamed to `exam_question_items`.
2. Whether version publication is enforced with a carefully designed database trigger or a single privileged service transaction plus database immutability triggers.
3. Whether attempt question order is materialized per attempt (recommended) or generated deterministically at read time.
4. Whether the immutable version includes media/attachments and how their retention is handled.
5. Whether score/mark snapshots are stored on attempt-question rows or derived from immutable versions.

## 11. Safety boundary

- No Drizzle source code changed.
- No migration generated or executed.
- No Neon SQL executed.
- No RLS, grants, triggers, functions, roles, or data changed.
- No PR merged and no deployment performed.

This specification is ready for a dedicated review of its key shapes and transaction boundaries; it is not yet an executable migration.
