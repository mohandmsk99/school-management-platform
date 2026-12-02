# Application-layer review — exams and student answers

**Status:** Inspection only; no application code or Neon changes made.
**Reviewed ref:** `feature/phase-54-48-database-foundation`
**Related design:** `packages/database/docs/exam-answer-reconciliation.md`

## 1. Result

The current application is still a bootstrap scaffold. There is no exam, question, option, attempt, answer, grading, or exam-settings service/controller/API implementation to reconcile yet.

### API

- `apps/api/src/app.module.ts` registers only `HealthController`.
- `apps/api/src/main.ts` starts NestJS and applies the `api/v1` prefix.
- `apps/api/src/health.controller.ts` exposes only a health response.
- Its only test checks the health response.

### Web

- `apps/web/src/app/page.tsx` is a placeholder landing page.
- No exam authoring, student exam-taking, result, or settings UI exists in this reviewed ref.

### Telegram bot

- `apps/telegram-bot/src/index.ts` starts grammY and implements only `/start`.
- It requires a single `TELEGRAM_BOT_TOKEN` environment variable.
- No school-specific bot routing, exam flows, answer submission, or outbound exam notification implementation exists in this scaffold.
- The current bot test only asserts that the token variable name equals itself; it does not test bot behavior.

### Worker

- `apps/worker/src/index.ts` is a placeholder process.
- No exam scheduling, automatic submission, grading, or notification jobs exist.
- The current worker test only checks a literal placeholder string.

## 2. Test maturity

The database schema test checks table inventory and selected structural properties such as composite foreign-key column counts. It is useful as a schema-shape smoke test, but it does not prove:

- actual SQL constraints reject invalid cross-tenant or cross-exam rows;
- a question has exactly one correct option;
- true/false questions have exactly two controlled options;
- question options remain historically stable after attempts exist;
- attempt limits or score aggregation are correct;
- application authorization prevents students from reading or changing another student's attempt;
- a teacher can access only exams within assigned school/class/subject scope.

The present test suite must therefore not be described as exam acceptance, integration, or security coverage.

## 3. Implementation sequence recommended

1. Finalize the target exam/settings/attempt/answer schema after the live catalog reconciliation.
2. Add database integration tests against a disposable PostgreSQL/Neon branch for valid and invalid relationships.
3. Implement shared contracts and validation for the two approved question types only.
4. Implement API services with transaction boundaries for exam publication, attempt creation, answer upsert/submission, and grading.
5. Enforce authorization on every request using current session, active membership, school, role, teacher assignment, and student enrollment state.
6. Implement web exam authoring and student attempt flows.
7. Implement school-specific Telegram integration only after bot-to-school identity and secret isolation are established; do not use one shared token as a school selector.
8. Implement worker jobs only after idempotency, outbox, retries, and audit semantics are specified.
9. Add end-to-end acceptance tests and negative authorization tests before any production rollout.

## 4. Minimum acceptance scenarios before release

- A student cannot read or modify another student's attempt, even within the same school.
- A student cannot submit an answer for an exam they are not eligible/enrolled to take.
- A teacher cannot create or edit an exam outside their current assignment scope.
- A question cannot be published with invalid option/correctness cardinality.
- An answer cannot reference a different question's option, another exam's question, or another school's attempt.
- Duplicate Telegram updates cannot create duplicate attempts or answers.
- Retried answer submission is idempotent and does not create duplicate records.
- Closing, timeout, or disconnect behavior preserves the approved answers-so-far semantics.
- Highest/latest/average scoring produces deterministic results under ties and incomplete attempts.
- Every privileged change to exam content, settings, grading, or attempt state is auditable.

## 5. Readiness decision

**Not ready for feature implementation or production deployment.** The repository establishes a useful monorepo and database-mapping foundation, but its API, web, Telegram bot, and worker are placeholders. This is expected for the bootstrap stage; it is not a defect in a completed exam feature.

No code behavior, database schema, grants, RLS policies, migrations, or deployment targets were changed during this review.
