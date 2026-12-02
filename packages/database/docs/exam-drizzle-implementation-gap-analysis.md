# Exam Drizzle Implementation Gap Analysis

Status: review-branch schema implementation in progress. Drizzle mappings and structural tests have changed on this branch; no migration has been generated or executed, and no Neon branch has changed.

Review ref: `review/phase-54-49-exam-answer-reconciliation`
Reviewed head before this documentation update: `f7700366edf7579906b105eaa7a86096371e2dee`.

## 1. Scope inspected

- `exam-questions.ts`, `question-options.ts`, `exam-attempts.ts`, `student-answers.ts`
- `student-enrollments.ts`, `teacher-assignments.ts`, `classrooms.ts`, `academic-years.ts`
- `schema/index.ts`
- Existing versioning/enrollment decisions and PostgreSQL integration fixtures.

This is a code-level mapping review, not a live-schema comparison. The live Development and Production differences are documented separately. Neither branch is an approved migration baseline.

## 2. Confirmed current Drizzle gaps

| Area | Current Drizzle declaration | Required target |
| --- | --- | --- |
| Logical question | `exam_questions` stores `question_text`, `question_type`, `marks`, and `question_order` directly. | Keep the logical slot stable; move content/type/marks/order into immutable version rows. |
| Question options | `question_options.question_id` points to the logical question. | Version options must belong to one exact `exam_question_version`; retain the legacy table only during a deliberate compatibility transition. |
| Version tables | No mappings for `exam_question_versions` or `exam_question_version_options`. | Add both mappings, composite candidate keys, lifecycle fields, and immutability enforcement in reviewed SQL. |
| Attempt presentation | No `exam_attempt_questions` mapping. | Snapshot the exact question version and presentation order shown to each attempt. |
| Answers | `student_answers` points to `question_id` and `selected_option_id`; `exam_id` is stored redundantly. | Bind each answer to an exact `attempt_question`; selected option must belong to that presented version. No free-text answer path in the first release. |
| Attempt identity | Attempt FK points to `school_members(school_id,id)`. | Bind to the exact enrollment, preserving school, academic year, classroom, and student member identity. |
| Enrollment candidate keys | `student_enrollments` currently has unique `(school_id,id)` and `(school_id,academic_year_id,id)`, but no declared unique key covering `(school_id,academic_year_id,classroom_id,member_id,id)`. | Add a matching candidate key (or a smaller precisely justified key) before a composite attempt FK can prove all dimensions. |
| Enrollment status | Enrollment status is active/completed/withdrawn. | FK proves identity; a transactionally safe service check and/or reviewed database guard must verify active eligibility when starting an attempt. Status can change after the attempt starts, so historical attempts must remain valid. |
| Attempt states | CHECK allows only in_progress/submitted/graded/cancelled. | Include expired and disconnected_submitted, and define consistent timestamps, grading, and legal transitions for all six states. |
| Settings/scoring | Attempt settings lack the complete approved attempt-mode/scoring contract. | Implement finite/unlimited limits and highest/latest/average; serialize attempt creation and lock scoring policy after the first attempt. |
| Scheduling | No fixed classroom interval reservation mapping. | Add a concurrency-safe non-overlap rule for fixed-time exams in the same classroom; availability window remains a separate concept. |

## 3. Enrollment-key conclusion

The current declarations already establish:

- `classrooms`: unique `(school_id, academic_year_id, id)`.
- `student_enrollments`: unique `(school_id, academic_year_id, id)`, and unique `(school_id, id)`.
- `student_enrollments`: direct FKs to the same-school academic year, classroom in that year, and school membership.

However, the current enrollment declaration does not expose a single composite unique key that lets an attempt FK assert that its enrollment is simultaneously the expected school, academic year, classroom, and student member. The target should add a candidate key on `(school_id, academic_year_id, classroom_id, member_id, id)`; the attempt should carry those identity columns and reference that exact key. This is intentionally redundant denormalization for referential proof, not a substitute for checking mutable enrollment status.

Teacher assignments are not the student eligibility authority for attempts. They are relevant to exam authoring/authorization, not to proving which student enrollment owns an attempt.

## 4. Versioned target mapping sequence

Implement in this dependency order on the review branch only:

1. Add the enrollment candidate key without weakening existing constraints.
2. Refactor `exam_questions` into a logical slot with stable identity and exam relationship.
3. Add `exam_question_versions` with version number, question text/type/marks/order, publication state/timestamps, and composite uniqueness.
4. Add `exam_question_version_options` referencing one exact version; preserve option order and correct-answer metadata.
5. Add `exam_attempts` enrollment identity columns and approved status semantics; keep exam identity provable through composite keys.
6. Add `exam_attempt_questions` to snapshot exact version and presentation order for each attempt.
7. Refactor `student_answers` to reference the exact attempt-question and version option; enforce one answer per presented question.
8. Add relations/exports and update schema-level tests.
9. Only after mapping and SQL-object design are coherent, author a candidate migration for disposable PostgreSQL. Do not generate or execute a migration against Neon.

## 5. Database invariants not expressible by simple Drizzle declarations alone

Reviewed SQL and/or transaction protocols will still be required for:

- exactly one correct option per published question version;
- at least two options for MCQ and exactly two for true/false;
- immutable published versions and options;
- consistent lock order between publication and option mutation;
- attempt-start eligibility against current enrollment status;
- serialization of finite attempt limits and scoring-policy lock;
- non-overlapping fixed classroom exam intervals;
- legal attempt state transitions and finalization semantics.

The existing PostgreSQL fixtures test portions of the intended contract, but they are test-only structures. They do not prove that the current Drizzle schema or either live Neon branch implements these invariants.

## 6. Safe implementation gates

### Gate A — Drizzle mapping

- Implement the target tables and composite keys on the review branch only.
- Keep schema exports, inferred types, relations, and structural tests in sync.
- Avoid executable migration generation until the source mapping and reviewed SQL objects agree.

### Gate B — disposable PostgreSQL

- Use the existing PostgreSQL 16 CI service and a separate disposable schema/database.
- Apply candidate SQL only to that disposable target.
- Test positive/negative FK cases, publication invariants, rollback, and two-connection concurrency.
- Prove lock waiting/order deterministically (for example via PostgreSQL lock/activity inspection), not with timing-only sleeps.

### Gate C — shared database safety

- Re-inspect both live branch schemas, grants, RLS, triggers, functions, views, and consumers before proposing convergence.
- Re-check row counts and data shape; previous zero-row observations are historical and must not be treated as current proof.
- Prepare separate Development and Production plans, data preservation steps, and rollback limitations.
- Obtain explicit execution approval before any shared Neon change. Production remains out of scope for direct experimentation.

## 8. Review-branch implementation progress

The first source-mapping slice has now been implemented on this review branch:

- `student_enrollments` has a unique candidate key on `(school_id, academic_year_id, classroom_id, member_id, id)`.
- `exam_questions` is now represented as a stable logical slot.
- Added Drizzle mappings for `exam_question_versions` and `exam_question_version_options`.
- Added `exam_attempt_questions` to bind an attempt to the exact question version presented.
- Added `exam_attempt_question_options` to snapshot the exact options and their presentation order for each attempt-question.
- `exam_attempts` now carries school/year/classroom/student/enrollment identity and includes all six approved statuses.
- `student_answers` now references an option snapshot actually presented in that attempt, which itself is constrained to the exact question version.
- `exams` now distinguishes timed and untimed duration with a paired CHECK contract.
- `exam_settings` now models finite/unlimited attempt limits and highest/latest/average scoring (default latest).
- Added `exam_schedule_slots` with exact exam-to-teacher-assignment and teacher-assignment-to-classroom composite references, plus a valid interval check. Separate unique candidate keys support these references.
- Added structural schema assertions for these composite relationships.

This is an implementation slice, not a completed exam schema. The legacy `question_options` mapping remains temporarily present pending an explicit compatibility/removal decision. Attempt-state transition enforcement, scoring-policy lock after first attempt, question publication SQL/immutability, active-enrollment eligibility, and exclusion-based schedule overlap prevention are not yet implemented in reviewed migration SQL. The schedule table is only the relational mapping; it does not itself prevent overlapping intervals.

The source mapping currently contains five new exam tables in addition to the pre-existing tables. The PostgreSQL integration fixtures still represent test-only target behavior. The new Drizzle mapping has not yet been proven by a generated migration or a clean disposable-database application. Do not infer migration readiness from TypeScript or structural tests alone.

## 9. Safety status

- Drizzle schema mappings, structural tests, and documentation changed on the review branch only.
- No migration generated or executed.
- No Neon SQL, DDL, DML, grants, RLS, triggers, functions, roles, or data changed.
- No merge or deployment performed.

Next implementation unit: run the full CI against this review branch, then implement and test reviewed SQL invariants (including a PostgreSQL exclusion constraint for classroom schedule overlap) on disposable PostgreSQL. Follow with the two-session concurrency suite.
