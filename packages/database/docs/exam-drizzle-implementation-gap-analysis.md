# Exam Drizzle Implementation Gap Analysis

Status: review-branch implementation in progress. Drizzle mappings and
PostgreSQL fixtures have been added on this branch. No migration has been
generated or executed, and neither Neon branch has changed.

Review ref: `review/phase-54-49-exam-answer-reconciliation`.

## 1. Scope

Reviewed the exam, question-version, option-snapshot, attempt, answer,
enrollment, teacher-assignment, and fixed-schedule mappings; schema assertions;
and PostgreSQL integration fixtures.

This is a code-level review. The live Development and Production differences
remain documented separately, and neither live branch is treated as an approved
migration baseline.

## 2. Current review-branch mapping

The current Drizzle mapping includes:

- `student_enrollments` candidate key on
  `(school_id, academic_year_id, classroom_id, member_id, id)`.
- Stable logical `exam_questions` slots, with content/type/marks/order held in
  `exam_question_versions`.
- `exam_question_version_options` attached to one exact question version.
- `exam_attempt_questions` and `exam_attempt_question_options` to snapshot
  the exact versions and option presentation shown to an attempt.
- `exam_attempts` bound to the exact enrollment identity and carrying the six
  approved statuses.
- `student_answers` constrained to an option snapshot actually presented in
  that attempt.
- `exam_settings` for finite/unlimited attempts and highest/latest/average
  scoring, defaulting to latest.
- `exam_schedule_slots` tied by composite foreign keys to the exam's teacher
  assignment and the classroom/year represented by that assignment.

The legacy `question_options` mapping remains temporarily present pending a
deliberate compatibility/removal decision.

## 3. Database invariants still requiring reviewed SQL or transaction protocols

- Exactly one correct option per published question version.
- At least two options for multiple-choice and exactly two for true/false.
- Immutability of published versions and options.
- A consistent lock order between publication and option mutation.
- Active-enrollment eligibility when starting an attempt.
- Serialization of finite attempt limits and locking scoring policy after the
  first attempt.
- Legal attempt-state transitions and finalization semantics.
- Non-overlapping fixed classroom exam intervals.

The publication fixture tests the first three invariants and uses the
logical-question lock as the serialization point. It remains a test-only
contract, not production trigger SQL.

## 4. Fixed classroom schedule overlap

Candidate SQL is stored at:

`packages/database/sql/phase-54-49-exam-schedule-overlap.sql`.

It enables `btree_gist` and adds a GiST exclusion constraint over school,
academic year, classroom, and the half-open interval
`tstzrange(starts_at, ends_at, '[)')`. This rejects true overlaps while
allowing adjacent slots where one ends exactly as the next begins. The existing
positive-duration CHECK remains necessary.

The disposable fixture is
`src/integration/exam-schedule-overlap.integration.test.ts`. It covers overlap
rejection, adjacent intervals, different classrooms, different schools, and
invalid intervals. The fixture creates a temporary table using the same
exclusion expression; it does not apply the candidate ALTER TABLE statement to
the real schema.

Before any migration proposal, confirm that the target PostgreSQL environment
supports `btree_gist` and that the migration role is allowed to create or use
the extension. No assumption is made about Neon extension privileges.

## 5. PostgreSQL test evidence and limitations

The CI workflow has a dedicated PostgreSQL 16 service job. The general quality
job may skip integration suites because it does not set `TEST_DATABASE_URL`;
the dedicated integration job is the authoritative execution path for those
fixtures.

Latest CI run: `46835326272`.

- TypeScript, lint, general tests, and build passed.
- The dedicated PostgreSQL 16 integration job passed all 22 tests across four
  integration files.
- The schedule exclusion suite passed all four cases.
- The two-session publication suite passed both lock-order cases.
- The remaining quality-job failure is formatting in four files:
  `exam-publication-concurrency.integration.test.ts`,
  `exam-schedule-overlap.integration.test.ts`,
  `exam-schedule-slots.ts`, and `schema.test.ts`.

The first concurrency attempts exposed two fixture problems: raw transaction
commands did not reliably pin a session, and short idle timeouts could reset
session settings. The final fixture now uses postgres.js `begin` callbacks to
pin each transaction and disables idle disconnection for those connections.
The latest dedicated PostgreSQL run confirms the lock-wait assertions pass.

These fixtures are focused contracts, not proof that the full Drizzle schema
has been migrated and validated end to end.

## 6. Safe implementation gates

### Gate A — source mapping

- Keep schema exports, inferred types, composite keys, and structural tests in
  sync.
- Preserve the legacy mapping until compatibility and data-transition
  requirements are resolved.
- Do not generate a shared-database migration from an incomplete source mapping.

### Gate B — disposable PostgreSQL

- Apply candidate SQL only to a disposable PostgreSQL database.
- Validate the complete schema and all SQL objects, not only isolated fixture
  tables.
- Test positive and negative FK cases, publication invariants, rollback,
  schedule exclusion, and deterministic two-session concurrency.
- Prove lock waiting/order using PostgreSQL activity/lock inspection rather than
  timing-only sleeps.

### Gate C — shared database safety

- Re-inspect both live branches' schemas, grants, RLS, triggers, functions,
  views, consumers, row counts, and data shape before proposing convergence.
- Prepare separate Development and Production migration plans, preservation
  steps, and rollback limitations.
- Obtain explicit execution approval before any shared Neon change. Production
  remains out of scope for direct experimentation.

## 7. Safety status

- Changes in this phase are confined to the review branch and disposable CI
  fixtures.
- No migration generated or executed.
- No Neon SQL, DDL, DML, grants, RLS, triggers, functions, roles, settings, or
  data changed.
- No merge or deployment performed.
- PR #4 remains Draft.

Next implementation unit: confirm the two-session test fix in CI, then complete
the reviewed SQL for attempt transitions, eligibility, and scoring-policy
locking.
