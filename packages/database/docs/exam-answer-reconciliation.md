# Exam configuration and student-answer reconciliation — Phase 54.49

**Status:** Read-only design review; no application or database behavior changed.
**Base:** `feature/phase-54-48-database-foundation`
**Review branch:** `review/phase-54-49-exam-answer-reconciliation`
**Neon:** Development and Production inspected previously; no writes performed.

## 1. Scope and safety

This review reconciles the current Drizzle declarations and documented live-schema drift for `exams`, `exam_settings`, `exam_questions`, `question_options`, `exam_attempts`, and `student_answers`.

It does not generate SQL or migrations, change live Neon schemas, alter application behavior, or authorize a deployment. The current mapping represents the Development branch, not a converged Development/Production baseline.

## 2. Findings in the current mapping

### 2.1 Student answers

The current Development mapping requires `student_answers.selected_option_id` and constrains `answer_text` to NULL. It also uses composite foreign keys to bind:

- the answer to an attempt in the same school and exam;
- the answer to a question in the same school and exam;
- the selected option to that exact question in the same school.

This is a strong structural tenant/exam boundary and should be preserved in the target. The approved product supports only single-correct multiple-choice and true/false questions, so an option-based answer model is suitable; free-text answers are not required.

However, the current schema does **not** enforce the following cross-row rules:

- every multiple-choice question has exactly one correct option;
- every true/false question has exactly two controlled options and exactly one correct option;
- an answer's selected option is valid for the question type;
- option sets cannot be edited in a way that invalidates already submitted answers.

A normal row-level CHECK constraint cannot count sibling option rows. These invariants require a trusted transactional question-publication/update path and/or carefully designed database constraint triggers. They must be enforced at the point a question becomes publishable, not by a UI-only check.

### 2.2 Duplicate exam configuration

The Development model stores configuration in the one-to-one `exam_settings` table. Production additionally stores five configuration columns directly on `exams`:

- `max_attempts`
- `shuffle_questions`
- `shuffle_options`
- `show_result_immediately`
- `allow_review`

Development also has a trigger that creates default `exam_settings` when an exam is inserted. The documented defaults differ from Production's exam-level defaults, notably `show_result_immediately`.

Keeping both locations as independently writable sources would allow contradictory values. The preferred target is one canonical configuration record per exam, with `exam_settings` as the single source of truth, because it is already modeled as a one-to-one child and has a lifecycle guard. Production-only duplicate columns should be reconciled only after all application references and existing values have been inventoried and a deterministic backfill/consistency plan is reviewed.

### 2.3 Approved attempt and scoring rules are not fully represented

The current `exam_settings.max_attempts` allows 1–20. The approved product also permits unlimited attempts, which needs an explicit representation (for example, a documented nullable/unlimited mode or a dedicated limit mode) rather than silently treating an arbitrary large number as unlimited.

The approved scoring policies are highest score, latest attempt, and average score. No corresponding canonical scoring-policy field is visible in the current `exam_settings` declaration. Add this to the target design only after defining how cancelled, unsubmitted, and ungraded attempts participate in each calculation.

## 3. Recommended target invariants

1. Keep every answer tied by composite keys to its school, exam attempt, exam, question, and selected option.
2. Keep `selected_option_id` required for the approved question formats; do not introduce free-text/essay support.
3. Restrict `question_type` to `multiple_choice` and `true_false`.
4. At publication, require at least two options for multiple choice and exactly two controlled options for true/false; require exactly one correct option for either type.
5. Freeze question/option structure once an attempt can reference it, or use versioned question snapshots. Do not silently change the meaning of an option after students have answered.
6. Permit at most one answer per question per attempt, as the existing unique index intends.
7. Select `exam_settings` as the canonical home for attempts, shuffling, result visibility, review, and score-selection policy; do not maintain independently editable duplicates on `exams`.
8. Define unlimited attempts explicitly and enforce the approved maximum for finite attempts.
9. Define scoring policy values as exactly `highest`, `latest`, and `average`, with deterministic treatment of cancelled, incomplete, and ungraded attempts.
10. Preserve the existing same-school composite relationships and test cross-school, cross-exam, cross-question, and cross-option rejection.

## 4. Required acceptance tests

### Question and option integrity

- Reject question types other than `multiple_choice` and `true_false`.
- Reject publishing a multiple-choice question with zero or one option.
- Reject publishing a multiple-choice question with zero or more than one correct option.
- Reject publishing a true/false question unless it has exactly two controlled options and exactly one correct option.
- Reject an answer that selects an option belonging to another question, exam, or school.
- Reject duplicate answers for the same question and attempt.
- Verify that option edits/deletions cannot silently invalidate submitted answers or change their historical meaning.
- Verify concurrent publication/option edits cannot leave a published question with an invalid correct-option count.

### Exam settings and scoring

- Verify one canonical settings row per exam and deterministic defaults.
- Verify no contradictory independently writable settings remain after reconciliation.
- Verify finite attempt limits, including the lower and upper boundaries.
- Verify unlimited attempts are represented explicitly and do not bypass abuse/rate controls.
- Verify highest/latest/average scoring with multiple attempts, including ties.
- Define and test treatment of cancelled, in-progress, submitted-but-ungraded, and graded attempts.
- Verify the same exam's effective settings are consistently applied by web, API, and Telegram entry points where relevant.

### Tenant integrity

- Attempt cross-school references for every answer relationship and expect database rejection.
- Attempt to pair an answer with an attempt from one exam and a question from another exam in the same school and expect rejection.
- Attempt to select an option from another question in the same exam and expect rejection.
- Verify authorization still checks active membership and current roles; composite foreign keys are integrity controls, not a substitute for runtime authorization or RLS.

## 5. Migration blockers

Before generating or applying a migration:

1. Inspect all application references to the five Production-only `exams` fields and to `exam_settings`; determine which values are currently read/written and whether data exists.
2. Reconcile actual constraints, indexes, trigger definitions, trigger function bodies, and grants on both branches.
3. Decide the canonical representation for unlimited attempts and scoring policy.
4. Design publication-time enforcement for option counts/correctness and immutability/versioning.
5. Define a safe backfill and conflict-resolution rule for duplicated exam settings; never choose one value silently when the two sources disagree.
6. Test the target on a disposable Neon branch with positive and negative tenant-boundary tests.
7. Preserve existing audit/session/attempt history and verify rollback behavior.

No migration should be generated from the current partial mapping, and neither shared Neon branch should be modified as part of this review.

## 6. Outcome

The current Development answer model is a reasonable starting point for the approved option-only question types and has valuable composite tenant/exam constraints. It is not yet sufficient to certify question correctness or safe option lifecycle. The exam settings model also needs an explicit canonical-source decision and approved attempt/scoring semantics before schema convergence.

**Disposition:** retain the current code as a review baseline; do not merge or migrate based solely on this document. The next safe implementation step is to inspect the application layer and live catalog details, then add executable tests and a reconciled target mapping on an isolated branch.
