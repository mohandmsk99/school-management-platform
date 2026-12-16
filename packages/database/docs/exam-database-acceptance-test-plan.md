# Exam Database Acceptance Test Plan

Status: specification only — no database or application changes are performed by this document.

Target schema reference: `review/phase-54-49-exam-answer-reconciliation`.
The Development schema is the stronger starting point for answer integrity, but neither live branch is treated as an approved migration baseline.

## 1. Test boundaries

Tests must be split into three layers. Passing one layer does not imply that the others pass.

1. **Database constraint tests** — execute real SQL against an isolated disposable PostgreSQL database created from the candidate schema. Verify both accepted writes and rejected writes.
2. **Transactional service tests** — exercise the actual application transaction boundaries for publication, attempt creation, answer submission, grading, and scheduling. These tests must use a real PostgreSQL instance, not mocks alone.
3. **Authorization and integration tests** — exercise authenticated API/bot entry points and verify actor, school, membership, enrollment, and bot-school boundaries.

Do not run destructive or mutation tests against Neon Development or Production. Use a disposable local/CI database or a dedicated isolated test branch with explicit safeguards.

## 2. Fixtures and baseline

Create deterministic fixtures in the isolated test database:

- School A and School B.
- An active academic year and classroom in each school.
- Student A enrolled in School A's classroom; Student B enrolled in School B's classroom.
- Teacher A with an active teacher membership and assignment to School A's classroom/year.
- One draft exam for School A tied to Teacher A's valid assignment.
- One multiple-choice question with at least two options, exactly one marked correct.
- One true/false question with exactly two controlled options, exactly one marked correct.
- One attempt belonging to Student A for the School A exam.
- A second exam and question in School A, plus corresponding School B records, to test same-school and cross-school mismatches.

All fixtures must be created through test setup code and rolled back or discarded with the test database.

## 3. Database integrity acceptance tests

| ID    | Scenario                                                                                       | Expected result                                                   | Primary enforcement                                                              |
| ----- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| DB-01 | Insert a valid answer selecting an option belonging to its question, exam, school, and attempt | Accepted                                                          | Composite foreign keys and uniqueness                                            |
| DB-02 | Reference an exam from School B while inserting a School A attempt or question                 | Rejected                                                          | Composite foreign keys                                                           |
| DB-03 | Reference an attempt from a different exam than the answer's exam                              | Rejected                                                          | Composite foreign key including school, attempt, and exam                        |
| DB-04 | Reference a question from a different exam than the answer's exam                              | Rejected                                                          | Composite foreign key including school, exam, and question                       |
| DB-05 | Select an option belonging to another question in the same exam                                | Rejected                                                          | Composite foreign key including school, question, and option                     |
| DB-06 | Select an option from another school                                                           | Rejected                                                          | Composite foreign key including school, question, and option                     |
| DB-07 | Insert two answers for the same attempt and question                                           | Rejected                                                          | Unique constraint                                                                |
| DB-08 | Insert an answer with no selected option under the approved option-only answer model           | Rejected                                                          | NOT NULL / check constraint                                                      |
| DB-09 | Insert an answer with both option and free-text answer fields when free text is not supported  | Rejected; free-text column should not exist in the approved model | Schema contract test                                                             |
| DB-10 | Insert a question type outside single-correct MCQ and true/false                               | Rejected                                                          | CHECK constraint                                                                 |
| DB-11 | Create duplicate option ordering within the same question                                      | Rejected                                                          | Unique constraint                                                                |
| DB-12 | Delete exam settings while the exam still exists                                               | Rejected or prevented through the approved deletion lifecycle     | FK / trigger / service lifecycle; exact mechanism must be documented             |
| DB-13 | Create an exam and verify default settings are created exactly once with approved defaults     | Settings row exists with expected values                          | Transactional trigger or service transaction; choose one authoritative mechanism |
| DB-14 | Attempt to create duplicate settings for one school/exam                                       | Rejected                                                          | Unique constraint                                                                |

For rejection tests, assert the specific constraint or documented error contract, not merely that some error occurred. Expected PostgreSQL classes commonly include:

- `23503` — foreign-key violation.
- `23505` — unique violation.
- `23514` — check violation.
- `23P01` — exclusion violation, if an exclusion constraint is selected for scheduling.

Do not assert a particular SQLSTATE for trigger or service failures until the implementation explicitly defines it.

## 4. Question publication invariants and concurrency

A question must not become publishable unless its option set is valid at the publication transaction boundary.

- **PUB-01 — MCQ cardinality:** reject publication with fewer than two options.
- **PUB-02 — MCQ correct answer:** reject publication with zero correct options.
- **PUB-03 — MCQ single correct answer:** reject publication with more than one correct option.
- **PUB-04 — true/false cardinality:** require exactly two controlled options.
- **PUB-05 — true/false correct answer:** require exactly one correct option.
- **PUB-06 — draft flexibility:** allow incomplete option sets while the question remains a draft, if that is the approved authoring workflow.
- **PUB-07 — publication atomicity:** if validation fails, no published state or partial publication side effect remains.
- **PUB-08 — concurrent edits:** run two concurrent transactions that attempt to alter options or publish the same question. The final committed state must still satisfy the cardinality invariants.
- **PUB-09 — post-publication immutability:** once an attempt references a published question version, changes to its prompt, type, option identities, option text, ordering, or correctness must not silently alter the version presented to that attempt.
- **PUB-10 — version transition:** an authorized edit after publication must create a new version or follow another explicitly approved versioning process; historical attempts retain the exact question/option snapshot they received.

A normal row-level CHECK constraint cannot count sibling option rows. Enforce these invariants with a transactionally serialized publication service and suitable locking, or a carefully designed deferred constraint trigger. A simple application pre-check without locking is insufficient because concurrent requests can race.

## 5. Attempt eligibility and school authorization

These are service-transaction and authorization tests, not guarantees provided by the current composite foreign keys alone.

- **AUTH-01:** Student A can start an attempt only when the account, session, school membership, school, academic year, and enrollment are active and valid.
- **AUTH-02:** A user without an active student role cannot start a student attempt.
- **AUTH-03:** A student enrolled in another classroom cannot start the exam unless the exam's target audience explicitly includes that enrollment.
- **AUTH-04:** An enrollment in another school cannot authorize access to this exam.
- **AUTH-05:** The exam's teacher assignment must be valid for the same school, classroom, and academic year.
- **AUTH-06:** A teacher cannot create or manage an exam outside their active assignment and school membership.
- **AUTH-07:** A school administrator cannot access another school's exam or attempt data.
- **AUTH-08:** Revoke a session or deactivate membership/enrollment/school between requests; the next protected transaction must deny the operation.
- **AUTH-09:** A stale or revoked session must never become valid again through renewal or reuse.
- **AUTH-10:** Concurrent attempt creation must not exceed the configured attempt limit.

Eligibility checks must run inside the same transaction that creates the attempt or performs the protected action, with appropriate row locks or equivalent concurrency control. If a composite enrollment foreign key is added, it can prove a referenced enrollment belongs to the relevant school/student/class/year, but it cannot by itself prove mutable status is currently active.

## 6. Attempt limits and scoring

Test the supported attempt policies as explicit configurations:

- **ATT-01 — one attempt:** first attempt succeeds; a second attempt is rejected.
- **ATT-02 — limited attempts:** exactly the configured number can be created; the next is rejected, including under concurrent requests.
- **ATT-03 — unlimited attempts:** repeated attempts are allowed without an artificial numeric cap, subject to abuse controls and operational limits.
- **ATT-04 — policy changes:** changing the limit after attempts exist follows a documented rule and cannot retroactively invalidate completed attempts.
- **SCORE-01 — highest:** final score is the highest eligible completed score.
- **SCORE-02 — latest:** final score is the score from the latest eligible completed attempt, using a deterministic timestamp and tie-breaker.
- **SCORE-03 — average:** final score is the average of the eligible completed attempts, with defined rounding precision.
- **SCORE-04 — ties:** equal scores and equal timestamps resolve deterministically.
- **SCORE-05 — incomplete/cancelled:** confirm whether incomplete, disconnected, cancelled, or administratively terminated attempts count for each policy; encode the decision in tests.
- **SCORE-06 — no eligible attempt:** result is represented consistently as absent/ungraded, not as an accidental zero.
- **SCORE-07 — correctness source:** scoring uses the immutable question version and answer key applicable to that attempt, not a subsequently edited draft.

The product policy for incomplete/cancelled attempts and rounding must be decided before implementation; do not infer it from database defaults.

## 7. Timing and classroom scheduling

- **TIME-01:** support per-student duration, no duration, and fixed opening time as distinct supported modes.
- **TIME-02:** reject attempt creation before the fixed opening time.
- **TIME-03:** enforce the applicable deadline consistently on answer submission and finalization.
- **TIME-04:** if a student disconnects, the server retains already accepted answers and finalizes according to the approved disconnect policy; client-side state is not authoritative.
- **TIME-05:** warn before early submission in the user interface, but do not treat the warning as a security control.
- **SCHED-01:** reject overlapping fixed-time exams for the same classroom.
- **SCHED-02:** permit overlapping exams in different classrooms where otherwise authorized.
- **SCHED-03:** test boundary conditions: one exam ending exactly when another begins, timezone conversion, daylight-saving transitions where relevant, and null/open-ended durations.
- **SCHED-04:** concurrent creation/update of two overlapping exams must not bypass the conflict rule.

If the scheduling model can express intervals cleanly, consider a PostgreSQL exclusion constraint using a range type and a classroom key. If the rule depends on complex audience or status conditions, use a transactionally locked service operation and document the concurrency strategy. Do not rely on a non-atomic “check then insert”.

## 8. Telegram and API integration acceptance tests

These tests become executable once the corresponding application features exist:

- **INT-01:** replaying the same Telegram update ID does not create duplicate attempts, answers, or side effects.
- **INT-02:** the bot identity is bound to exactly its configured school; a message received by the wrong school's bot cannot access another school's data.
- **INT-03:** outgoing notifications and message logs are scoped to the same school and bot.
- **INT-04:** duplicate answer-submit requests are idempotent or return a stable already-submitted response.
- **INT-05:** a request from an unauthenticated or unauthorized API/bot actor cannot read or mutate another student's attempt.
- **INT-06:** API and bot paths enforce the same attempt, timing, enrollment, and scoring rules.

These must be behavioral tests against real handlers and database transactions. The current repository application scaffold does not yet implement exam workflows, so these tests are specifications, not claims of existing coverage.

## 9. CI execution requirements

Before calling these tests implemented:

1. Provision a disposable PostgreSQL service/container for CI with a pinned major version matching the target environment.
2. Apply only the candidate test schema to that disposable database.
3. Run database integrity tests against PostgreSQL itself; do not substitute SQLite or mocks.
4. Run transaction/concurrency tests with at least two independent database connections.
5. Keep fixtures isolated per test or test suite and clean up by dropping the disposable database/container.
6. Fail CI if a test is skipped, silently downgraded to a mock, or cannot connect to PostgreSQL.
7. Publish the PostgreSQL version, migration/schema revision, test command, and result summary in CI logs.
8. Keep Neon Development and Production credentials out of test jobs.

## 10. Exit criteria for this review

This review phase is complete only when:

- The canonical answer model and settings source of truth are approved.
- The schema migration plan explicitly reconciles Development and Production without losing required data.
- Every DB-01 through DB-14 test is implemented and passes on an isolated PostgreSQL database.
- Publication, eligibility, concurrency, attempt, scoring, timing, and scheduling tests are implemented for the selected policies.
- API/Telegram integration tests are added when those workflows are implemented.
- A rollback strategy and pre/post-migration verification queries are reviewed.
- No Neon changes are made until a separate execution step is explicitly scheduled and safeguarded.

Current state: this file is a test specification only. No SQL, migrations, application code, Neon branches, or production data were changed by writing it.
