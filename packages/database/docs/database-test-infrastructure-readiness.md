# Database Test Infrastructure Readiness

Status: repository inspection only — no test infrastructure, workflow, schema, or database was changed by this assessment.

## Inspected files

- Root `package.json`
- `pnpm-workspace.yaml`
- `packages/database/package.json`
- `.github/workflows/ci.yml`
- `packages/database/drizzle.config.ts`
- `packages/database/README.md`
- `packages/database/src/client.ts`
- `packages/database/src/schema/schema.test.ts`

## What exists today

- The repository uses pnpm 10.8.1, Node.js 22.16.0, Vitest 3.1.1, Drizzle ORM 0.44.5, and PostgreSQL.js 3.4.7.
- The database package test command is `vitest run`.
- Current schema tests inspect Drizzle table metadata: mapped table names, foreign-key column counts, and selected index/check metadata.
- The root CI workflow runs install, typecheck, lint, Vitest, build, and formatting checks.
- The Drizzle config requires `DATABASE_URL_UNPOOLED`; it is configured for PostgreSQL and the public schema.
- The database README explicitly prohibits generating/applying migrations or using `drizzle-kit push` until Development/Production reconciliation and a reviewed baseline are complete.

## Gaps and risks

1. There is no PostgreSQL service/container in the current CI workflow.
2. There is no database integration-test command or dedicated integration-test suite in the database package.
3. Existing schema tests do not connect to PostgreSQL and cannot prove that PostgreSQL accepts/rejects writes as expected.
4. There is no reviewed canonical DDL/migration baseline to install into a disposable test database. The current Drizzle mapping is explicitly not migration-ready.
5. The workflow's push branch filters include `main`, `feature/**`, `fix/**`, and `release/**`, but not `review/**`. Its pull-request trigger targets `main` only. Therefore pushes to the current `review/phase-54-49-exam-answer-reconciliation` branch do not match the configured push filters, and a PR targeting a non-main branch would not match the configured PR filter.
6. A CI PostgreSQL container added before a canonical test schema exists would only prove that PostgreSQL starts; it would not validate the exam schema or acceptance criteria. Such a green job could create false confidence.

## Safe implementation sequence

1. Complete and approve the unified exam schema design, including answer model, settings source of truth, question versioning/publication, enrollment eligibility, attempt policy, and scheduling constraints.
2. Produce reviewed, deterministic DDL for a disposable test database. This is not a Neon migration and must not be generated from the current partial mapping without reconciliation.
3. Add a PostgreSQL CI service pinned to the intended major version, health checks, isolated test database credentials, and a fail-closed integration-test command.
4. Implement DB-01 through DB-14 against real PostgreSQL. Assert expected SQLSTATE/constraint names where the contract is defined.
5. Add transaction/concurrency tests using multiple independent connections for publication, attempt limits, and scheduling.
6. Add service/API/Telegram tests only as those workflows are implemented.
7. Ensure the workflow triggers on the chosen development/review branch policy. Prefer a deliberate PR-target strategy rather than broadening triggers without considering release controls.
8. Keep Neon credentials entirely out of these CI jobs.

## Current assessment

- Structural schema tests: present.
- PostgreSQL integration tests: absent.
- CI PostgreSQL service: absent.
- Canonical executable test schema: not yet approved/available.
- Neon writes: none.
- Migrations: none.
- Merge/deployment: none.

The next safe engineering task is to finish the canonical target DDL and its schema-drift reconciliation before adding a PostgreSQL-backed test suite. Until then, the acceptance plan remains a specification, not an implemented test suite.
