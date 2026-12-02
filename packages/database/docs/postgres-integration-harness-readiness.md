# PostgreSQL Integration Harness — Initial Readiness

Status: disposable PostgreSQL CI harness and initial exam relationship fixtures implemented; the fixture remains a candidate design test, not proof that the live or Drizzle schema implements these constraints.

## Implemented on the review branch

- GitHub Actions provisions a fresh PostgreSQL 16 service container for the database integration job.
- The service has a health check and a dedicated test-only database/user/password.
- The database package exposes `test:integration`.
- The integration suite uses only `TEST_DATABASE_URL`, opens a PostgreSQL connection, executes parameterized queries, and exercises transactional temporary-table DDL/DML.
- A disposable exam fixture tests school-scoped composite references, enrollment-to-exam class/year/member binding, attempt-question version binding, option-to-version binding, duplicate answers, and immutability of published versions/options.
- A separate publication fixture tests the approved cross-row option rules: MCQ requires at least two options and exactly one correct option; true/false requires exactly two options and exactly one correct option. It also verifies that option changes are rejected after publication.
- The publication fixture serializes publication and option mutations by locking the logical question row before validating or changing the option set.
- Negative cases include cross-class enrollment, cross-school answer references, a selected option from another version, and an answer version different from the version presented in its attempt.
- Pushes to `review/**` now trigger CI so this review branch is continuously checked.
- The integration job is separate from the ordinary quality job.

## Security and isolation properties

- No Neon URL or project secret is supplied to the integration job.
- The database exists only inside the GitHub Actions service container for that job.
- The test uses a disposable temporary table and does not create application tables or run migrations.
- No production or development database is contacted by this test.

## Important limitation

These tests execute real PostgreSQL constraints and triggers, but the exam tables are created as a test-only fixture inside the suite. They validate the candidate relational contract, not the current Drizzle declarations or either live Neon branch. They do not yet prove RLS, the actual candidate migration, transaction/concurrency rules, publication cardinality, active-enrollment authorization, or exam service transactions.

## Next implementation steps

1. Build a disposable test schema from reviewed, explicit test DDL or a reviewed migration fixture; never point this process at Neon.
2. Extend positive and negative composite-FK tests against the fixture and later run the same contract against the reviewed candidate schema.
3. Add publication cardinality tests (now covered by a test-only PostgreSQL routine); next, add explicit two-session race tests and later test the real application publication transaction.
4. Add active-enrollment authorization and concurrent attempt-limit tests when the service transaction exists.
5. Add service-level authorization tests after the application services exist.
6. Keep CI green as a gate before any migration is considered for a disposable Neon branch.

## Current safety status

No Drizzle schema declarations were changed. No migration was generated or executed. No Neon SQL was run. No RLS, grants, roles, functions, triggers, or data were changed. No PR was merged and no deployment occurred.
