# PostgreSQL Integration Harness — Initial Readiness

Status: initial disposable PostgreSQL CI smoke harness implemented; schema-level integration coverage is not yet implemented.

## Implemented on the review branch

- GitHub Actions provisions a fresh PostgreSQL 16 service container for the database integration job.
- The service has a health check and a dedicated test-only database/user/password.
- The database package exposes `test:integration`.
- The smoke test uses only `TEST_DATABASE_URL`, opens a PostgreSQL connection, executes a parameterized query, and exercises transactional temporary-table DDL/DML.
- Pushes to `review/**` now trigger CI so this review branch is continuously checked.
- The integration job is separate from the ordinary quality job.

## Security and isolation properties

- No Neon URL or project secret is supplied to the integration job.
- The database exists only inside the GitHub Actions service container for that job.
- The test uses a disposable temporary table and does not create application tables or run migrations.
- No production or development database is contacted by this test.

## Important limitation

These are infrastructure smoke tests, not exam schema acceptance tests. They prove the CI runner can start PostgreSQL and the test process can connect and use a transaction. They do not yet prove the Drizzle schema, composite foreign keys, RLS, trigger behavior, immutable question versions, enrollment constraints, concurrency rules, or exam service transactions.

## Next implementation steps

1. Build a disposable test schema from reviewed, explicit test DDL or a reviewed migration fixture; never point this process at Neon.
2. Add positive and negative tests for composite foreign keys and tenant isolation.
3. Add tests for immutable published question versions and version-bound answer options.
4. Add tests for enrollment-to-exam class/year/member consistency.
5. Add transaction/concurrency tests for attempt limits and question publication.
6. Add service-level authorization tests after the application services exist.
7. Keep CI green as a gate before any migration is considered for a disposable Neon branch.

## Current safety status

No Drizzle schema declarations were changed. No migration was generated or executed. No Neon SQL was run. No RLS, grants, roles, functions, triggers, or data were changed. No PR was merged and no deployment occurred.
