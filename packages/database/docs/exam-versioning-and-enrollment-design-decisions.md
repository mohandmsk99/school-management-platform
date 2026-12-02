# Exam Versioning and Enrollment Design — Resolved Decisions

Status: design decisions for the next implementation specification; no executable SQL and no database changes.
Review ref: `review/phase-54-49-exam-answer-reconciliation`.

This document resolves the open choices left by `exam-question-versioning-and-enrollment-integrity-design.md` and aligns them with the approved exam policy.

## 1. Decisions at a glance

| Topic                   | Decision                                                                                                                                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Logical question table  | Keep the name `exam_questions`; it becomes the stable exam question slot, not the mutable prompt/answer content.                                                                                                            |
| Version table           | Add `exam_question_versions`; one logical question can have multiple numbered immutable published versions.                                                                                                                 |
| Option table            | Add `exam_question_version_options`; options and correctness belong to a single version.                                                                                                                                    |
| Publication enforcement | One privileged application transaction validates and publishes; database triggers/permissions prevent mutation of published versions and options.                                                                           |
| Attempt presentation    | Materialize `exam_attempt_questions` at attempt creation; persist question order and option presentation order per attempt.                                                                                                 |
| Marks                   | Read question maximum marks from the immutable version; do not duplicate it in attempt-question rows in the first release. Persist attempt-level total-maximum snapshot if exam-level totals can change for future cohorts. |
| Media/attachments       | Out of scope for the first exam release; add a separately versioned attachment model only when a concrete media requirement is approved.                                                                                    |
| Enrollment binding      | Attempt references the exact enrollment and the exam's exact school/classroom/academic-year identity through composite FKs.                                                                                                 |
| Historical rows         | Restrict deletion of enrollments, attempts, published versions, and referenced options. Archive rather than delete.                                                                                                         |

## 2. Logical question versus version

Keep `exam_questions` as the stable slot within an exam:

- Identity and placement: `school_id`, `exam_id`, `id`, `question_order`.
- It does not hold the authoritative student-facing prompt, type, marks, or options after versioning is introduced.
- It may hold lifecycle fields for the slot (for example active/archived), but must not duplicate version content.

Add `exam_question_versions`:

- `id`, `school_id`, `exam_id`, `question_id`, `version_number`.
- `question_text`, `question_type`, `marks`.
- `status` with at least draft and published; include publisher and publication timestamp.
- Unique `(school_id, question_id, version_number)`.
- Composite unique identities sufficient for FKs: `(school_id, exam_id, question_id, id)` and `(school_id, question_id, id)` as required by the final FK graph.

A version is created as draft. Publishing it does not overwrite the previous version. For each attempt, exactly one published version is selected for each included logical question.

A published version remains immutable even if no attempt has yet referenced it. This follows the approved policy and removes timing ambiguity for students already viewing an exam.

## 3. Version option and publication integrity

Add `exam_question_version_options` with version-scoped identity and fields:

- `school_id`, `exam_id`, `question_id`, `question_version_id`, `id`.
- `option_text`, `option_order`, `is_correct`.

The final FK should prove the option belongs to the exact question version. Enforce unique option order within a version and a composite unique key for answer references.

Publication is a single transaction that locks the logical question and target draft version, validates the entire option set, and changes the version state to published only after all checks pass.

Validation rules:

- MCQ: at least two options, exactly one correct.
- True/false: exactly two options, exactly one correct; the application supplies the two controlled labels/translations and does not accept an arbitrary number of choices.
- All option text is non-empty; order values are positive and unique.

Database-side immutability guard:

- Reject UPDATE/DELETE of a published version.
- Reject INSERT/UPDATE/DELETE of options belonging to a published version.
- Reject transition from published back to draft.
- Allow a new draft version as the only correction path.

The publication service transaction is responsible for cross-row cardinality validation. The database guard is responsible for preventing subsequent mutation. Trigger functions must have reviewed owner, fixed safe search_path, narrow execute privileges, and explicit behavior for privileged maintenance. RLS and grants remain separately designed and must not be assumed to be supplied by these triggers.

## 4. Per-attempt presentation snapshot

Add `exam_attempt_questions`:

- `id`, `school_id`, `exam_id`, `attempt_id`.
- `question_id`, `question_version_id`.
- `presented_order`.
- Optional stable audit metadata such as presentation creation timestamp.

The attempt-question row references:

1. The attempt under the same school and exam.
2. The logical question under the same school and exam.
3. A published version belonging to that exact logical question.

Persist the question order per attempt. This supports the approved shuffle setting and ensures a retry/reload presents the same order.

For option shuffling, add a per-attempt option-presentation relation (recommended table: `exam_attempt_question_options`) that maps each option in the immutable version to its displayed order for that attempt. It must reference the exact version-option row and the attempt-question row. This prevents a refresh from reshuffling options and gives the UI a stable order without changing canonical option order.

The answer record should reference the `exam_attempt_questions` row and the selected option in that same question version. The composite FK must reject an option from another question or another version.

Create attempt, attempt-question rows, and option-presentation rows in one transaction. If any snapshot row fails, roll back the attempt creation.

## 5. Marks and result snapshots

Question marks come from the immutable question version and are not copied to attempt-question rows in the first release. Because the referenced version cannot change, this is stable and avoids two competing values.

At attempt creation, store an `exam_total_marks_snapshot` on the attempt if the exam's composition can be revised for future attempts. This preserves the denominator used for that particular attempt. The snapshot must equal the sum of the selected versions' marks, validated in the same attempt-creation transaction.

Awarded marks and correctness are finalized by trusted server-side grading. Clients cannot submit correctness or awarded marks. Persist exact numeric values and keep rounding rules from the approved policy.

## 6. Enrollment and exam identity

The exam's class and academic year must be derived from its teacher assignment or duplicated under a composite FK that proves exact agreement. Preferred target:

- Keep `teacher_assignment_id` on exam.
- Add `academic_year_id` and `classroom_id` to exam for direct relational binding.
- Add a composite unique key to teacher assignments over `(school_id, academic_year_id, classroom_id, id)`.
- Add a composite FK from exam `(school_id, academic_year_id, classroom_id, teacher_assignment_id)` to that exact teacher assignment.

Add a composite unique key to enrollments over `(school_id, academic_year_id, classroom_id, member_id, id)`.

Attempt retains `school_id`, `exam_id`, `academic_year_id`, `classroom_id`, `student_member_id`, and `enrollment_id`. Its FKs prove:

- the exam is in the declared school/class/year;
- the enrollment belongs to that same school/class/year and exact student member.

Do not use cascading deletion for enrollment history. Status is mutable and must be checked in the attempt-creation transaction and at protected operations. The FK proves identity, not current eligibility.

## 7. Attempt creation transaction and concurrency

Use one service transaction for:

1. Verify session, membership, student role, school, academic year, and active enrollment.
2. Lock exam and teacher-assignment rows in a documented global lock order.
3. Verify exam publication, availability, schedule, and active assignment.
4. Lock or serialize the student's attempt-limit counter for that exam.
5. Verify finite/unlimited attempt policy and allocate the next attempt number atomically.
6. Select the currently published version for each logical question.
7. Create attempt and presentation snapshots (question and option order).
8. Store total-marks snapshot and commit.

Concurrent starts must not exceed the finite attempt limit. A plain COUNT followed by INSERT without a lock/serializable strategy is prohibited. Use a stable per-(school, exam, student) serialization key or another PostgreSQL strategy proven by concurrency tests.

Define the policy for enrollment withdrawal racing with attempt creation: whichever transaction obtains the agreed enrollment lock first determines eligibility; once the attempt transaction commits, it records a valid historical start. Subsequent protected operations re-check the current enrollment status according to the approved access policy.

## 8. First-release scope

Included:

- MCQ and true/false only.
- Immutable published question versions.
- Version-scoped options and correctness.
- Attempt-specific question and option ordering.
- Enrollment-bound attempts.
- Exact numeric marks and server-side grading.

Deferred:

- Image/audio/video question attachments.
- Reusable question bank shared across exams.
- Essay/free-text responses.
- Multi-correct answers.
- Editing a published version in place.
- Cross-exam version reuse.

## 9. Acceptance tests to add

- New draft version may be edited; published version cannot be edited or deleted.
- New version publication leaves prior version and its answer key unchanged.
- Concurrent publication and option edits cannot publish an invalid option set.
- Attempt snapshots bind to one published version per logical question.
- Reloading an attempt preserves question and option order.
- Answer option from another version is rejected by FK.
- Attempt creation fails if enrollment class/year/student differs from exam.
- Attempt creation fails for inactive enrollment or inactive teacher assignment.
- Concurrent attempt starts cannot exceed finite limit.
- Attempt total-marks snapshot equals the selected version marks sum.
- Historical attempts remain gradable after a new version is published.
- Referenced enrollment and published version cannot be deleted.

## 10. Implementation sequence

1. Add a disposable PostgreSQL integration-test service to CI and a local test harness.
2. Add Drizzle declarations for the new relational model on the review branch only.
3. Add migration-generation checks against a disposable database URL, never a shared Neon URL.
4. Implement publication and attempt-creation transaction services.
5. Add database immutability guards with reviewed function security attributes.
6. Add answer persistence and grading against attempt snapshots.
7. Run schema, integration, authorization, tenant-isolation, and concurrency acceptance tests.
8. Reconcile target DDL against both live Neon branches in read-only mode.
9. Only after explicit execution approval, prepare a separately reviewed migration and rollback plan for a disposable Neon branch.

## 11. Safety status

No source code or Drizzle schema has been changed by this design decision. No SQL or migration has been generated or run. No Neon branch, data, role, grant, policy, trigger, or function has been changed. No pull request has been merged and no deployment has occurred.
