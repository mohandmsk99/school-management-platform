# Exam Policy Edge-Case Decisions

Status: candidate product contract for the first exam release. This document resolves the six open design points in the unified target design; it is not executable DDL and does not authorize changes to either shared Neon branch.

Review ref: `review/phase-54-49-exam-answer-reconciliation`.

## 1. Scoring default

- New exams default to `latest` scoring.
- The setting is stored explicitly in the canonical `exam_settings` row; application code must not infer it from a missing value.
- Teachers may choose `highest`, `latest`, or `average` before the first student attempt.
- The chosen policy becomes immutable once the first attempt is created. To use a different policy after that point, create a new exam (or a separately designed exam revision) rather than silently changing historical results.

Rationale: latest is a predictable default for a classroom quiz and avoids silently rewarding an earlier high score after a student has demonstrated later progress. This is a product default recommendation for the first release, not a fact derived from the live schema.

## 2. Attempt lifecycle and scoring eligibility

Use explicit attempt states; do not infer lifecycle from nullable timestamps.

| Attempt state            | Meaning                                                        | Included in final score?      |
| ------------------------ | -------------------------------------------------------------- | ----------------------------- |
| `in_progress`            | Student may still answer                                       | No                            |
| `submitted`              | Student submitted; grading may still be pending                | Not until grading is complete |
| `graded`                 | Submission is finalized and has a valid score                  | Yes                           |
| `cancelled`              | Attempt was cancelled by an authorized actor/system rule       | No                            |
| `expired`                | Time limit ended and server finalized the accepted answers     | Yes, after grading            |
| `disconnected_submitted` | Connection was lost; server finalized already accepted answers | Yes, after grading            |

Rules:

1. An in-progress attempt never contributes to highest/latest/average.
2. A submitted-but-ungraded attempt is pending, not zero; it is excluded until grading is complete.
3. A cancelled attempt is excluded from every scoring policy.
4. A disconnected attempt is finalized using only answers successfully persisted by the server before disconnect/expiry, then graded normally.
5. Expiry is not cancellation: the server finalizes accepted answers and grades them.
6. If no eligible graded attempt exists, the result is `ungraded`/absent, never an invented score of zero.
7. For `latest`, compare server-side finalization timestamp, then attempt UUID ascending as a deterministic tie-breaker.
8. Attempt status transitions must be validated server-side and recorded in the audit trail. Clients cannot mark attempts graded or cancelled.

## 3. Published question editing and historical preservation

Use immutable published question versions for the first release.

- Draft questions and options may be edited freely.
- Publication validates the complete option set atomically.
- A published version is immutable, including prompt, question type, marks, option text/order/identity, and correct-answer key.
- Any edit after publication creates a new version; it never overwrites the version already presented to a student.
- Each attempt-question record references the exact immutable version shown to that student.
- Old versions remain available for grading, review permissions, audit, and historical reporting.

This is preferable to freezing only after the first attempt because it avoids a period where a published question could change while another student is viewing it, and it gives a stable audit record. The implementation must not claim versioning is complete until the version FK and service-level publication transaction are tested.

## 4. Fixed-time exam scheduling

Keep the student availability window and the classroom timetable interval as distinct concepts, but make the timetable interval optional.

- The availability window controls when a student may start: `available_from` and optional `available_until`.
- A fixed classroom schedule is an explicit `timestamptz` interval with a start and end, tied to the exam's validated teacher assignment/classroom.
- The schedule interval is required only for exams explicitly placed on the classroom timetable.
- Two active fixed-time exams in the same classroom may not overlap. An exam ending exactly when another begins is allowed.
- Exams in different classrooms may overlap.
- Availability windows alone do not reserve classroom timetable time and therefore do not trigger the classroom conflict rule.
- Store instants as `timestamptz`; render and accept local timetable times using the school's configured timezone.
- Enforce overlap under concurrency using a PostgreSQL exclusion constraint over a half-open time range where feasible, or a transactionally locked scheduling service. A check-then-insert query without serialization is not acceptable.

This allows an exam to have a fixed student opening time without incorrectly treating every availability window as a classroom booking.

## 5. Score precision and tie rules

- Persist raw awarded marks and maximum marks using exact `numeric` types, not floating-point types.
- Calculate percentage from the exact numeric values.
- Round the displayed percentage to two decimal places using decimal half-up rounding.
- Keep the unrounded score available for ranking and audit; do not repeatedly round intermediate values.
- For `latest`, use server finalization time, then attempt UUID ascending for a stable tie-break.
- For equal scores under `highest`, the displayed score is unchanged; if a representative attempt is needed for feedback, select the latest finalized attempt, then UUID ascending.
- For `average`, average eligible graded percentages at full precision, then round once to two decimal places.
- Define behavior for zero maximum marks as invalid exam configuration; publication must reject it.

## 6. Scoring-policy changes after attempts exist

The scoring policy is locked when the first attempt is created.

- Before the first attempt: an authorized teacher may change the scoring policy.
- After the first attempt: the policy cannot be changed in place.
- A policy change for a future cohort requires a new exam or a separately modeled exam revision with an explicit cohort boundary.
- Existing results are never silently recalculated under a newly selected policy.
- Any administrative correction must be an auditable, separately authorized operation with before/after values and a reason.

## 7. Acceptance-test additions

Add these cases to the executable acceptance suite:

- Cancelled attempts are excluded from all policies.
- In-progress and submitted-but-ungraded attempts are excluded, not treated as zero.
- Expired and disconnected-submitted attempts count only after server finalization and grading.
- A disconnected attempt contains only server-persisted answers.
- Published question versions cannot be updated or deleted; a revision creates a new version.
- An attempt remains linked to the exact question version it received.
- Scoring policy changes are accepted before the first attempt and rejected after it.
- Equal finalization timestamps produce deterministic latest selection.
- Average is rounded once to two decimal places using decimal half-up.
- Zero-mark exams cannot be published.
- Adjacent schedule intervals are accepted; overlapping intervals in the same classroom are rejected, including concurrent inserts.
- Availability windows without a timetable reservation do not create a classroom conflict.

## 8. Implementation boundary and safety

These decisions define a candidate first-release contract. They do not claim that the current repository implements exam workflows.

Before implementation:

1. Translate the contract into reviewed Drizzle schema changes and PostgreSQL DDL.
2. Build the disposable PostgreSQL integration environment.
3. Implement transaction and concurrency tests against that environment.
4. Verify migration behavior on a disposable database cloned from the target baseline.
5. Review rollback and data-preservation evidence.

Current live Neon Development and Production branches remain unchanged. No SQL, migration, grant, RLS, trigger, function, role, or data changes are performed by this document. No pull request is merged and no production deployment is performed.
