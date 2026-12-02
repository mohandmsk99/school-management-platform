# Exam Drizzle Implementation Gap Analysis

Status: read-only implementation review; no schema source, migrations, CI workflow, or Neon branch changed.

Review ref: `review/phase-54-49-exam-answer-reconciliation`.

## 1. Scope inspected

- Root `package.json`
- `packages/database/package.json`
- `packages/database/drizzle.config.ts`
- `packages/database/src/schema/index.ts`
- `exams.ts`, `exam-settings.ts`, `exam-attempts.ts`, `exam-questions.ts`, `question-options.ts`, `student-answers.ts`
- `.github/workflows/ci.yml`

The current Drizzle declarations are Development-oriented mappings and must not be treated as an approved migration baseline for either live Neon branch.

## 2. Confirmed gaps against the proposed target contract

| Area             | Current source declaration                                                                                                             | Required target work                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Exam duration    | `duration_minutes NOT NULL`, 1–600                                                                                                     | Add explicit `duration_mode`; allow NULL duration only for `none`; enforce the paired state with CHECK           |
| Attempt limits   | `max_attempts NOT NULL`, 1–20                                                                                                          | Add `finite/unlimited` mode; finite requires positive max; unlimited requires NULL                               |
| Scoring          | No scoring policy column                                                                                                               | Add explicit highest/latest/average policy; lock it after first attempt through a transactionally safe path      |
| Attempt states   | in_progress/submitted/graded/cancelled                                                                                                 | Add expired and disconnected-submitted semantics; define legal state transitions and timestamp/score consistency |
| Enrollment       | Attempt references school member only                                                                                                  | Add stable enrollment reference matching school/student/class/year; transactionally check mutable active status  |
| Question history | Questions/options are mutable rows; no version table                                                                                   | Add immutable published question version model and bind attempt-question presentation to exact version           |
| Publication      | No DB/service publication invariant visible in these declarations                                                                      | Validate option cardinality and exactly-one-correct rule atomically under serialization                          |
| Scheduling       | Availability timestamps exist; no classroom timetable reservation model                                                                | Add optional fixed schedule interval and concurrency-safe no-overlap enforcement per classroom                   |
| Settings         | Settings table has one row per exam but no attempt mode/scoring policy                                                                 | Extend canonical settings and remove duplicate Production settings only after consumer/dependency review         |
| Answers          | Development-style composite answer FKs; answer_text remains nullable with a check                                                      | Preserve composite integrity; remove answer_text from target only after consumer scan and schema review          |
| Defaults         | Current schema has a settings trigger in live Development, but trigger creation is not represented in these Drizzle table declarations | Choose exactly one default-creation owner (trigger or service); test exactly-once behavior                       |
| CI               | Quality workflow runs install/typecheck/lint/Vitest/build/format only                                                                  | Add disposable PostgreSQL service and real DB tests only after a candidate schema/migration exists               |

## 3. Additional source-level observations

1. The database package has `postgres` and Drizzle dependencies, but no dedicated database integration-test script or test database lifecycle harness is declared.
2. The current `db:generate` command reads `drizzle.config.ts`; that config requires `DATABASE_URL_UNPOOLED` at import/configuration time. This variable must never point at shared Neon for generation or test runs.
3. The current `db:migrate` command is a write operation. It must not be invoked against Development or Production as part of this review.
4. The CI workflow currently runs on pushes to main/feature/fix/release branches and PRs targeting main. It does not include `review/**` push branches.
5. There are no exam application services/controllers in the inspected application scaffold; database schema changes alone will not deliver exam functionality.
6. Current schema tests are structural and cannot establish PostgreSQL constraint behavior, transaction isolation, concurrent publication correctness, or authorization correctness.

## 4. Required implementation order

### Gate A — schema contract

Before editing Drizzle declarations:

- Define exact table/column names and status enums/checks.
- Define question version lifecycle and the attempt-to-version relationship.
- Define enrollment composite identity and the active eligibility transaction.
- Define schedule interval representation and exclusion/locking strategy.
- Define deletion/retention behavior for attempts, versions, exams, and settings.
- Define exact trigger/service ownership for settings creation and publication invariants.

### Gate B — disposable database

- Pin PostgreSQL major version to the supported production target after verifying it.
- Provision an isolated local/CI database with a generated random database name.
- Require an explicit test-only connection variable distinct from `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
- Fail closed if the host/database looks like either shared Neon branch or if a production-like URL is supplied.
- Apply only candidate migrations to the disposable database.
- Run positive, negative, transaction, concurrency, and rollback tests.
- Destroy the disposable database after the test run.

### Gate C — implementation

- Update Drizzle schema and relations.
- Generate migration artifacts only after reviewing the exact diff.
- Add SQL-level objects not representable in Drizzle declarations (for example carefully reviewed exclusion constraints or trigger functions) as explicit, reviewed migration SQL.
- Add database integration tests and service transaction tests.
- Add CI PostgreSQL service and ensure PRs targeting the review branch receive CI checks.
- Verify all tests on a clean database and on a disposable copy of each relevant schema shape.

### Gate D — shared database safety

Only after all previous gates pass:

- Prepare separate Development and Production convergence plans.
- Inspect grants, RLS, triggers, functions, dependent views, and all consumers.
- Record data preservation and rollback limitations.
- Obtain explicit execution approval for the shared Neon changes.
- Apply first to an isolated Neon branch, never directly to Production.

## 5. Safety status

- No source code or Drizzle schema changed in this review.
- No migration generated or executed.
- No CI workflow changed.
- No connection string read or used.
- No Neon SQL executed in this step.
- No grants, RLS, triggers, functions, roles, or data changed.
- No merge or deployment performed.

The next implementation unit should be a versioned exam-schema design specification, including enrollment identity and schedule constraints, followed by a disposable PostgreSQL harness. Do not generate executable migrations until those contracts are explicit.
