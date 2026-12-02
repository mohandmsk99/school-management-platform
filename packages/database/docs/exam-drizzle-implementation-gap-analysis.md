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

## 5. Attempt lifecycle and quota candidate

Candidate SQL is stored at
`packages/database/sql/phase-54-49-exam-attempt-lifecycle.sql`. It provides:

- A server-side attempt-start function that checks published exam status,
  availability, active teacher assignment and teacher membership, active
  student membership and role, and the exact active enrollment classroom/year.
- A per-school/exam/student transaction advisory lock for finite attempt quota
  allocation. The exam, assignment, enrollment, membership, schedule, and
  settings rows are locked in a documented order.
- A total-marks snapshot copied from the exam into each attempt at creation.
- A duration snapshot copied at attempt start: timed attempts store their exact
  duration in minutes and a server-computed `expires_at`; untimed attempts store
  both fields as `NULL`.
- Immutable duration/deadline snapshots and server-side expiry enforcement:
  attempts cannot be expired early, nor submitted after their deadline; an
  expired attempt is finalized with a database-generated submission timestamp.
- Candidate timing semantics: the duration countdown starts at attempt creation.
  A fixed schedule slot gates the start time but does not shorten the duration;
  availability windows remain a separate gate. This policy is documented for
  review and must be confirmed before migration.
- A school-active check before attempt creation.
- A state-transition trigger: in-progress attempts can be submitted, expired,
  disconnected-submitted, or cancelled; finalized attempts can then be graded.
  Submission timestamps are generated by PostgreSQL.
- A scoring-policy lock after the first attempt, serialized against attempt
  creation by a row lock on exam settings.
- A schedule-slot mutation guard that serializes schedule changes against
  attempt starts and freezes a slot once an attempt exists.

The candidate counts every created attempt against the attempt quota, including
cancelled attempts. Cancellation excludes an attempt from scoring, but this
quota treatment is a conservative anti-abuse proposal, not yet a separately
approved product decision. It must be confirmed before production migration.

The SQL deliberately does not grant execution or lifecycle-column update
permissions. The final privilege matrix must identify the trusted API and worker
roles; ordinary clients must not be able to mark attempts graded or cancelled.
The candidate functions are invoker-rights functions and do not independently
establish that authorization boundary. Audit-trail writes also need to be
integrated with the platform's approved audit contract before production use.

A new disposable integration fixture,
`src/integration/exam-attempt-lifecycle.integration.test.ts`, applies the
candidate SQL inside a uniquely named test schema and covers attempt creation,
school and enrollment eligibility, total-marks snapshots, state transitions,
scoring policy locking, cancelled-attempt quota treatment, two-session
quota serialization, timed/untimed duration snapshots, and deadline enforcement. The API must call the start function and materialize
attempt-question/option snapshots in the same surrounding transaction; a
standalone autocommit call would create an attempt without its presentation
snapshot. The fixture remains a focused SQL contract, not a full migration
rehearsal.

## 6. Trusted-role privilege design

A candidate role/operation matrix is documented at
`packages/database/docs/exam-attempt-privilege-matrix.md`. It separates the API
runtime, exam worker, Telegram worker, school-membership executor, lifecycle
function owner, audit writer, and migration owner. It explicitly denies direct
attempt lifecycle writes to application roles and replaces the generic
`transition_exam_attempt` exposure with narrow operation-specific entry points.

This is design documentation only. It does not create roles or grants. The
actual Development and Production role memberships, ownership, grants, default
privileges, RLS state, and function owners must be re-inventoried before any
privilege SQL is proposed. The current `AuthorizationContext.permissions`
helper is only a basic in-process predicate and is not evidence of a trusted
authorization boundary by itself.

Audit writes must be transactionally coupled to lifecycle mutations. The
current `audit_logs` mapping does not yet prove the append-only sequence/hash
contract, actor context, or failure atomicity; that integration remains open.

## 7. PostgreSQL test evidence and limitations

The CI workflow has a dedicated PostgreSQL 16 service job. The general quality
job may skip integration suites because it does not set `TEST_DATABASE_URL`;
the dedicated integration job is the authoritative execution path for those
fixtures.

Latest completed dedicated PostgreSQL 16 run: `46841383514`.

- The PostgreSQL integration job passed 34/34 tests across five exam fixtures, including the new timed/untimed snapshot, deadline immutability, and expiry-boundary cases.
- This includes publication validation and two-session publication locking,
  schedule exclusion, attempt lifecycle, active enrollment/school checks,
  scoring-policy locking, and concurrent finite-quota allocation.
- TypeScript, lint, general tests, build, and the normal `prettier --check .`
  check all passed in run `46841383514`.
- The earlier formatter-only diagnostic was removed; the normal formatting
  command is restored and passes.

The first concurrency attempts exposed two fixture problems: raw transaction
commands did not reliably pin a session, and short idle timeouts could reset
session settings. The final publication fixture uses postgres.js `begin`
callbacks to pin each transaction and disables idle disconnection. The
attempt-quota fixture uses separate pinned connections and observes the
PostgreSQL lock wait before releasing the first transaction.

These fixtures are focused contracts, not proof that the full Drizzle schema
has been migrated and validated end to end.

## 8. Safe implementation gates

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

## 9. Safety status

- Changes in this phase are confined to the review branch and disposable CI
  fixtures.
- No migration generated or executed.
- No Neon SQL, DDL, DML, grants, RLS, triggers, functions, roles, settings, or
  data changed.
- No merge or deployment performed.
- PR #4 remains Draft.

Next implementation unit: implement the narrow lifecycle entry points and
transactional audit integration against disposable PostgreSQL, then complete a
full migration rehearsal before any shared-database proposal.
