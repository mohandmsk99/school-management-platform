# Unified Exam Schema — Target Design Decisions

Status: proposed target design for review; not executable DDL and not a migration.
Review ref: `review/phase-54-49-exam-answer-reconciliation`.
Live branches: Development and Production remain unchanged.

## 1. Purpose and decision boundary

This document turns the verified Development/Production differences and the approved product requirements into a coherent target model for the exam domain.

It is a design proposal only. It does not modify Drizzle declarations, generate migrations, create SQL files, or write to Neon. Any later implementation must first translate this design into reviewed DDL and disposable-PostgreSQL tests.

## 2. Canonical decisions recommended

| Area                  | Proposed canonical rule                                                                                                                              | Reason                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Answer format         | Option-only; selected option is mandatory; no free-text answer                                                                                       | Product supports single-correct MCQ and true/false only                                |
| Tenant/exam integrity | Preserve Development-style composite FKs across school, exam, attempt, question, and selected option                                                 | Prevents cross-school, cross-exam, and wrong-question option references                |
| Question types        | Exactly `multiple_choice` and `true_false`                                                                                                           | Matches approved product scope                                                         |
| Settings source       | `exam_settings` is the only canonical settings row per exam                                                                                          | Avoids contradictory settings stored on both parent and child                          |
| Attempt limit         | Explicit finite/unlimited mode; finite mode requires a positive limit, unlimited mode has no numeric cap field value                                 | Avoids abusing a large integer to mean unlimited                                       |
| Scoring               | Explicit `highest`, `latest`, or `average` policy                                                                                                    | Matches approved scoring choices                                                       |
| Published content     | Published question/option content is immutable once an attempt can reference it; use version snapshots if editing published material is required     | Preserves historical answer meaning                                                    |
| Enrollment            | Every attempt must be linked to a valid enrollment in the exam's classroom and academic year, and active eligibility must be checked transactionally | A school membership FK alone does not prove class enrollment                           |
| Scheduling            | Fixed-time exam interval must be conflict-checked per classroom, including concurrent writes                                                         | Prevents two fixed-time exams in the same classroom at the same time                   |
| Duration              | Explicitly support per-student duration and no-duration mode                                                                                         | Current non-null `duration_minutes` does not represent the approved no-duration option |

## 3. Answer and option integrity

Retain the Development relationship shape:

- `student_answers(school_id, attempt_id, exam_id)` references the matching attempt and its exam.
- `student_answers(school_id, exam_id, question_id)` references the matching question in that exam.
- `student_answers(school_id, question_id, selected_option_id)` references an option belonging to that exact question.
- Unique answer identity remains one answer per attempt/question.
- `selected_option_id` remains NOT NULL; `answer_text` should be removed from the target schema rather than kept as an always-NULL feature.
- Question type remains constrained to the two approved values.

The Production model must be brought up to these relationships. The supporting composite unique keys on attempts, questions, and options must exist before the corresponding composite foreign keys are added.

## 4. Question publication and historical integrity

A question is publishable only when its complete option set is valid:

- Multiple choice: at least two options and exactly one correct option.
- True/false: exactly two controlled options and exactly one correct option.
- Option text must be non-empty and option ordering unique within the question.

These are cross-row invariants and cannot be guaranteed by ordinary row-level CHECK constraints. Publication must serialize changes to the question and its option set, for example by locking the parent question row within a transaction and validating the final option set before changing publication state. Any alternative database trigger strategy must prove equivalent concurrency safety.

Recommended lifecycle:

1. Draft questions/options may be edited.
2. Publication validates the full option set atomically.
3. Once an attempt references a published question, its prompt, type, marks, option IDs, option text, order, and correct-answer key are immutable for that version.
4. If editing after publication is a required workflow, create a new immutable question version and bind each exam attempt/question presentation to the version shown to the student. Do not update old version rows in place.

The simpler freeze-after-first-attempt approach is acceptable if product owners do not require edits to published questions after publication. The versioned approach is safer and more flexible but requires additional tables and application work; it should not be added without a concrete need.

## 5. Canonical exam settings

Keep one row per `(school_id, exam_id)` in `exam_settings`. No independently writable duplicates should remain on `exams`.

Recommended settings fields/semantics:

- `attempt_limit_mode`: `finite` or `unlimited`.
- `max_attempts`: positive integer when mode is finite; NULL when mode is unlimited.
- `scoring_policy`: `highest`, `latest`, or `average`.
- `shuffle_questions`: boolean.
- `shuffle_options`: boolean.
- `show_result_immediately`: boolean.
- `show_correct_answers`: boolean.
- `allow_review`: boolean.

Use a CHECK constraint to require:

- finite mode AND max_attempts >= 1; OR
- unlimited mode AND max_attempts IS NULL.

Do not silently map an existing value such as 20 to unlimited. A finite value remains finite unless a deliberate approved setting says otherwise.

Recommended deterministic defaults for new exams:

- finite attempt mode, max_attempts = 1;
- scoring_policy = `latest` (must be confirmed as the intended default before implementation);
- shuffle_questions = false;
- shuffle_options = false;
- show_result_immediately = false;
- show_correct_answers = false;
- allow_review = true.

The current Development settings trigger uses these boolean defaults and max_attempts=1. The proposed scoring default is new and requires product confirmation. Production's duplicate `show_result_immediately=true` default must not override the canonical settings default.

### Settings lifecycle

Choose exactly one mechanism to create defaults: either a database trigger or a service transaction. Do not create settings through both paths. The current Development trigger can be retained if its body, owner, search_path, execute privileges, and error behavior pass review. Otherwise replace it with a transactionally equivalent service path and test that an exam cannot become visible/published without settings.

## 6. Duration and fixed-time schedule

The current `exams.duration_minutes NOT NULL` conflicts with the approved no-duration option.

Recommended representation:

- `duration_mode`: `per_student` or `none`.
- `duration_minutes`: positive bounded integer when mode is `per_student`; NULL when mode is `none`.
- CHECK constraint enforces the two valid combinations.

Keep two concepts distinct:

1. **Availability window** — when students are allowed to start the exam (e.g. `available_from`, `available_until`).
2. **Fixed classroom schedule interval** — a specific scheduled start/end interval used for timetable conflict detection.

For fixed-time classroom exams, store an explicit schedule interval or a clearly defined equivalent. Derive the classroom from the exam's teacher assignment, and ensure that assignment belongs to the same school/classroom/academic year. Prevent overlapping active fixed-time intervals for the same classroom. A PostgreSQL exclusion constraint over a timestamp range is a strong option if its predicates and null semantics fit the final status model; otherwise use a transactionally locked scheduling service. A plain pre-insert SELECT is not concurrency-safe.

The exact timezone storage and display policy must be explicit. Store instants as `timestamptz`; use the school's configured timezone for user-facing timetable entry and rendering.

## 7. Enrollment-bound attempts

Current attempt FK to `school_members` proves only that the student member belongs to the school. It does not prove enrollment in the classroom/year for which the teacher assignment and exam are defined.

Recommended target:

- Bind an attempt to the qualifying `student_enrollments` row (or equivalent immutable enrollment reference).
- Ensure the referenced enrollment's school, student member, classroom, and academic year match the exam's teacher assignment.
- Validate current active status of school, membership, student role, classroom, academic year, teacher assignment, and enrollment inside the transaction that creates the attempt.
- Re-check session and authorization on every protected operation as required by the platform security model.
- Use row locks or another explicit serialization strategy where concurrent deactivation and attempt creation must have deterministic outcomes.

A composite FK can enforce stable identity relationships. It cannot guarantee mutable `status='active'` remains true at all future times; service transaction checks are still required.

## 8. Scoring policy contract — unresolved details to finalize

Policy names are fixed to `highest`, `latest`, and `average`, but these semantics must be finalized before implementation:

- Whether cancelled attempts are excluded from all scoring.
- Whether submitted-but-ungraded attempts are excluded until grading is complete.
- Whether disconnected attempts are finalized from accepted answers and then graded normally.
- Whether an in-progress attempt can ever contribute to a result.
- Rounding precision and tie-breaking for attempts with equal timestamps.
- Whether changing scoring policy after attempts exist affects only future attempts or recalculates all results.

Recommended safe default for discussion: score only submitted/graded, non-cancelled attempts; do not treat an ungraded attempt as zero; calculate average over eligible graded attempts; use server timestamp plus attempt ID as deterministic latest tie-breaker. This is a recommendation, not an already approved product rule.

## 9. Production convergence and migration order

Verified row counts for the six exam tables are zero on both live branches. Therefore there are currently no exam records in these tables to backfill. This does not remove the need to inspect dependent records, grants, triggers, functions, or future application consumers.

Proposed migration order, only after a separate execution plan is approved:

1. Establish required unique composite keys on parent tables.
2. Add any new nullable target columns and required supporting indexes.
3. Remove/resolve Production duplicate settings columns only after confirming no deployed consumer depends on them.
4. Add the target settings policy fields and explicit consistency constraints.
5. Add answer `exam_id` and composite answer FKs in Production after confirming the target relationships.
6. Remove `answer_text` from the target model after confirming no legitimate data/consumer needs it; current exam tables are empty in both branches.
7. Add attempt-to-enrollment linkage and validate all stable relationships.
8. Add question publication/version lifecycle enforcement.
9. Add duration mode and fixed schedule interval/conflict enforcement.
10. Validate all constraints and run positive/negative integration tests.
11. Record rollback limitations and verify all non-exam platform data remains unchanged.

Never generate and apply this migration directly to either shared Neon branch as the first test.

## 10. Decisions required before executable DDL

These are the remaining product/design decisions, not permission to modify Neon:

1. Confirm `latest` as the default scoring policy, or choose another default.
2. Confirm the recommended treatment of cancelled, incomplete, disconnected, and submitted-but-ungraded attempts.
3. Confirm whether published questions should be frozen after the first attempt (simpler) or support immutable version revisions (more flexible).
4. Confirm whether fixed-time exams need both a scheduled interval and a separate student availability window, or whether one interval is sufficient for the initial release.
5. Confirm the tie-breaking and rounding rules for scoring.
6. Confirm whether scoring-policy changes apply to existing attempts or only future attempts.

## 11. Safety status

- No Neon SQL or schema changes.
- No migrations generated or executed.
- No grants, RLS, triggers, functions, or roles changed.
- No application code changed.
- No merge or deployment.
- This document is a proposed target contract pending the decisions in section 10.
