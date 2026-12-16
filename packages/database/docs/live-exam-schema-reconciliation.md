# Live Neon catalog verification — exam and answer schema

**Date checked:** 2026-12-02
**Project:** `ExamSchool` (`bold-sun-98129193`), database `neondb`
**Branches:** Development `br-curly-cherry-ben0n2f3`; Production `br-round-rain-be7btybv`
**Method:** Neon table-schema inspection plus read-only catalog SELECTs and exact row counts.
**Changes:** None. No DDL, DML, grants, RLS, migration, or deployment was run.

## 1. Verified live facts

All six tables were inspected on both branches: `exams`, `exam_settings`, `exam_attempts`, `exam_questions`, `question_options`, and `student_answers`.

Exact row counts on both branches are zero for all six tables. This means the current exam schema has no existing exam/attempt/answer records to backfill, but it does not remove the need to preserve other platform data or review all dependent code and constraints.

## 2. Development branch

### Student answers

- `exam_id` is NOT NULL.
- `selected_option_id` is NOT NULL.
- `answer_text` must be NULL.
- Composite foreign keys enforce:
  - `(school_id, attempt_id, exam_id)` → `exam_attempts(school_id, id, exam_id)`;
  - `(school_id, exam_id, question_id)` → `exam_questions(school_id, exam_id, id)`;
  - `(school_id, question_id, selected_option_id)` → `question_options(school_id, question_id, id)`.
- A unique key allows at most one answer per question per attempt.

This is materially stronger than Production for exam/question/option consistency.

### Attempts

- Attempt identity is school-scoped and exam-scoped.
- A composite unique key on `(school_id, id, exam_id)` supports the answer FK.
- Student FK is to `school_members(school_id,id)`, not directly to a student enrollment record. Runtime authorization must therefore verify active student role and valid enrollment in the exam's classroom/year.

### Question and option model

- Question type CHECK permits only `multiple_choice` and `true_false`.
- Options are tied to a question and school.
- Option ordering is unique per question.
- No live constraint shown by table inspection enforces the number of options or exactly one correct option. The current `is_correct` boolean alone does not prove correctness cardinality.

### Settings and triggers

- `exam_settings` has a unique row per school/exam and max_attempts 1–20.
- `exams` has no duplicate attempt/shuffle/result/review columns.
- A trigger creates default settings on exam insertion. Its defaults are max_attempts=1, no shuffling, show_result_immediately=false, show_correct_answers=false, allow_review=true.
- A second trigger prevents direct deletion of settings while the parent exam exists.

## 3. Production branch

### Student answers

- No `exam_id` column.
- `selected_option_id` is nullable.
- `answer_text` is nullable, and the CHECK allows either selected option or text.
- Foreign keys independently bind attempt, question, and option by school, but the option FK does not include `question_id`. Therefore the database does not prove that the selected option belongs to the same question referenced by the answer.
- The Production schema consequently permits weaker relationships than Development and permits a text answer path outside the approved option-only product model.

### Attempts

- No unique composite key `(school_id,id,exam_id)` was found.
- This prevents the stronger three-column answer→attempt→exam FK currently used in Development.

### Question and option model

- Question type CHECK still permits only the two approved types.
- Production lacks the Development composite unique key `(school_id,exam_id,id)` on exam_questions.
- Production lacks the Development composite unique key `(school_id,question_id,id)` on question_options.
- Neither branch has a cross-row constraint enforcing option count or exactly one correct option.

### Settings and triggers

- Production `exams` duplicates five settings columns: max_attempts, shuffle_questions, shuffle_options, show_result_immediately, allow_review.
- `exam_settings` also exists. Its max_attempts CHECK is only >0 (no upper bound), while the duplicated `exams.max_attempts` is constrained 1–20.
- The settings table default for `show_result_immediately` is false, while Production's duplicated `exams.show_result_immediately` default is true.
- No non-internal triggers were found on the six inspected exam tables in Production. In particular, Production does not have the Development default-settings creation trigger or direct-settings-delete guard.

## 4. Confirmed convergence blockers

1. The two branches do not implement equivalent answer integrity. Development is the stronger candidate baseline for composite school/exam/question/option references.
2. Production's free-text-capable answer shape conflicts with the approved option-only question formats.
3. Production lacks the composite keys needed to prove that a chosen option belongs to the answer's question.
4. Production's duplicated exam settings and conflicting defaults make it unsafe to choose a source by assumption.
5. The Development default-settings trigger and delete guard must be consciously carried into the unified design (or replaced by an equally safe transactional lifecycle).
6. Neither branch enforces exact option/correct-answer cardinality.
7. Neither branch's FK alone proves the attempt owner is an actively enrolled student; authorization and enrollment checks remain necessary.
8. Attempt limit semantics and the approved highest/latest/average scoring policy still need explicit representation and tests.

## 5. Recommended target direction

- Converge on the Development-style option-only answer representation and composite FKs, after reviewing all consumers and ensuring equivalent supporting unique keys exist.
- Keep question types restricted to `multiple_choice` and `true_false`.
- Use `exam_settings` as the single canonical source for exam behavior; remove duplicate Production-only columns only through a reviewed migration after confirming application usage and values.
- Decide a documented unlimited-attempt representation and add the three approved scoring policies.
- Enforce question publication atomically: multiple choice requires at least two options and exactly one correct; true/false requires exactly two controlled options and exactly one correct.
- Freeze or version published questions/options once attempts exist, preserving the historical meaning of answers.
- Validate active student membership, student role, school status, and enrollment at attempt creation and every protected operation.

## 6. Required next work

1. Inspect the full definitions of Development and Production routines/triggers related to exam creation and settings, and all relevant grants/RLS posture.
2. Search the full repository for use of the Production-only duplicated settings fields and answer_text before selecting migration actions.
3. Finalize unlimited-attempt and scoring semantics.
4. Add database integration tests on a disposable branch, including intentionally invalid cross-question option references.
5. Prepare a non-destructive migration proposal and rollback plan only after the target model is signed off.

**Disposition:** Live verification confirms the Development schema is the stronger starting point, but the branches are not converged and Production is materially weaker for answer integrity. Keep both shared branches unchanged.

## 7. Additional application/schema cross-check

The Drizzle declarations on the reviewed feature ref match the stronger Development-style composite answer relationships, including the three-column answer→attempt/exam, answer→exam/question, and answer→question/option keys. They do not match Production's weaker answer constraints.

The current Drizzle `exam_attempts` model also references `school_members` only. It does not bind an attempt to a specific `student_enrollments` row, classroom, or academic year. The `exams` model binds to a teacher assignment, but a foreign key alone does not prove that the assignment is still active or that its teacher role remains valid. These are explicit authorization/business-integrity gates, not facts guaranteed by the present schema.

The schema test currently verifies that selected composite foreign keys have the expected number of columns. It does not execute SQL against PostgreSQL, validate actual rejection behavior, enforce question option cardinality, or test enrollment/role authorization. Treat it as a structural unit test only.

Repository source inventory on this ref contains only scaffold API, web, Telegram bot, and worker files; there are no exam services or controllers to search for consumers of Production-only duplicated settings. Therefore, before any future application implementation, the target schema and API contracts can be designed cleanly, but a claim that existing production code has no references cannot be made from this repository state.
