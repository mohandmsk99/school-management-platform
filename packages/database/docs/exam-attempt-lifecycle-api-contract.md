# Exam Attempt Lifecycle API Contract

Status: design-only contract. No database functions, roles, grants, policies,
triggers, or Neon settings are changed by this document.

Related design:

- [Privilege matrix](./exam-attempt-privilege-matrix.md)
- Candidate SQL: `../sql/phase-54-49-exam-attempt-lifecycle.sql`

## 1. Security boundary

The generic candidate `app_private.transition_exam_attempt` is not an
application API. It accepts a target status and optional marks, so granting it
to a runtime role would permit callers to request operations outside their
intended authority. It must be removed from the exposed surface or retained
only as an ungranted internal helper after the operation-specific functions
have been independently reviewed.

No operation may trust a caller-supplied school, member, student, teacher,
status, timestamp, score, or reason as proof of authority. Actor identity must
come from a verified server-side database context whose lifecycle and
anti-spoofing properties are documented and tested. That trusted actor-context
contract has not yet been reconciled with the live Neon role/session setup;
therefore this document defines behavior but does not invent a context
variable or claim that current application roles satisfy it.

## 2. Operation-specific contract

### `submit_exam_attempt(attempt_id)`

- Caller: authenticated student through `app_runtime`.
- Resolve the actor from trusted server context; do not accept a student/member
  identifier as an authorization argument.
- Lock the attempt row and verify that the actor owns the exact attempt and
  its bound active enrollment in the same school.
- Require `status = 'in_progress'`.
- If `expires_at` is non-null and database time is at or beyond the deadline,
  reject submission and leave expiry to the trusted expiry operation.
- Set status to `submitted`; the database sets `submitted_at` and
  `updated_at`. The caller cannot supply either timestamp or marks.
- Save/validate final answer state before this transition in the same
  transaction, using the existing validated answer-save contract.

### `finalize_disconnected_attempt(attempt_id, disconnect_proof)`

- Caller: trusted API recovery path, not the student client.
- Verify a server-recorded disconnect/recovery condition bound to this exact
  attempt and a server-side cutoff. Client-supplied claims are not proof.
- Lock the attempt; require it still be `in_progress`.
- Persist only answers accepted by the server before the cutoff. Never accept
  a replacement answer payload from the disconnected client.
- Require the attempt deadline has not already passed; if it has, use the
  expiry operation instead.
- Set `disconnected_submitted`; server timestamps the transition.
- The exact disconnect-proof source and cutoff storage must be specified
  before implementation. Until then this entry point remains unavailable.

### `expire_due_exam_attempts(batch_size)`

- Caller: `exam_worker` only.
- Select due `in_progress` attempts using database time and row locking with
  `SKIP LOCKED`; cap and validate batch size.
- Recheck `expires_at <= clock_timestamp()` after acquiring each row lock.
- Only timed attempts with a non-null deadline can expire through this path.
- Set `expired` and server-generated `submitted_at`/`updated_at`.
- Do not accept a caller-provided time, target status, actor member, or marks.
- The worker cannot grade, cancel, submit, or alter answers through this
  function.

### `grade_exam_attempt(attempt_id)`

- Caller: trusted grading path. For teacher-initiated grading, resolve and
  verify the teacher's active school membership, teacher role, and exact
  active assignment within the same school/class/year. The authority for
  school-admin grading is not yet approved and must not be inferred.
- Lock the attempt and require a finalizable state:
  `submitted`, `expired`, or `disconnected_submitted`.
- Calculate marks inside the database from the immutable
  `exam_attempt_questions`, presented option snapshots, correct-answer
  snapshots, and persisted `student_answers`.
- Do not accept marks, correct option IDs, answer keys, or scoring policy from
  the caller.
- Apply the immutable scoring-policy snapshot and exact numeric marks rules;
  enforce `0 <= earned_marks <= total_marks_snapshot`.
- Set `graded`; server timestamps the update.
- Repeated grading must be idempotent or reject an already graded attempt;
  it must never silently overwrite a prior grade. A correction workflow, if
  required, needs a separate audited design.

### `cancel_exam_attempt(attempt_id, reason_code)`

- Not exposed in the first implementation until the cancellation policy is
  approved.
- The actor classes allowed to cancel, permitted reason codes, whether
  cancellation consumes quota, and treatment of already-persisted answers
  must be explicit.
- Client-provided free-form reason text cannot grant authority.
- System cancellation must use a separate trusted operation and a
  server-defined reason code.
- Cancellation must not erase attempt, answer, or audit history.

### `start_exam_attempt(school_id, exam_id, enrollment_id)`

- Existing candidate start operation remains subject to the same trusted actor
  context requirement. It must prove that the resolved student owns the exact
  active enrollment; caller-supplied IDs only identify the requested target.
- It creates the attempt and materializes the presented question and option
  snapshots in the same transaction. A start operation that commits without
  those snapshots is incomplete and must not be used by the application.
- The attempt deadline begins only after required locks and start-window
  rechecks complete, as specified by the current candidate SQL.

## 3. Transactional audit requirement

Every successful start, submission, disconnect finalization, expiry, grading,
and (once approved) cancellation must append exactly one corresponding event
to the approved append-only security log chain in the same transaction as the
attempt mutation. If either write fails, both must roll back.

The existing `audit_logs` Drizzle mapping alone does not demonstrate the
approved sequence/hash chain, append-only enforcement, trusted actor context,
or atomicity requirements. The approved `security_log_chain_entries` design
must be located and reconciled before SQL is written. Do not substitute
`audit_logs`, application logs, or an unverified new table for that source of
truth.

Required event fields include the tenant, trusted actor/system principal,
action, target attempt and exam, server timestamp, correlation ID, prior and
resulting status, reason/source for system operations, and grading-policy
snapshot/result where applicable. The chain writer must derive sequence and
hash values using the approved algorithm while holding the required
serialization lock; callers must not supply sequence numbers or hashes.

## 4. Shared invariants

- Lock order must be documented and consistent across start, submit, disconnect,
  expire, grade, answer-save, schedule mutation, and audit append.
- Revalidate school status, membership, enrollment, assignment, and attempt
  state inside the protected transaction; stale API authorization is not
  sufficient.
- All state transition timestamps and scoring values are server-derived.
- Attempt identity, enrollment binding, duration/deadline snapshot, presented
  question versions, and presented option identities are immutable.
- A failed authorization or invalid transition writes no lifecycle mutation
  and no audit event.
- Runtime clients have no direct write privilege over attempt lifecycle fields.
- Telegram workers have no exam attempt, answer, or grading authority.

## 5. Required implementation gates

1. Locate the approved security log-chain schema, hash algorithm, sequence
   serialization, actor-context source, and append-only enforcement.
2. Reconcile the trusted database actor context with the live API/session model
   without weakening tenant isolation.
3. Implement each narrow function on disposable PostgreSQL only.
4. Remove or keep ungranted the generic transition function.
5. Add positive and negative integration tests for every actor and transition,
   including concurrent submit/expire/grade races and rollback when audit append
   fails.
6. Verify role ownership, EXECUTE grants, direct table privileges, and RLS
   behavior using the actual proposed runtime principals.
7. Review complete SQL, rollback plan, and acceptance results before any
   separate request for shared Neon execution approval.

## 6. Explicitly unresolved product decisions

- Whether cancelled attempts consume the attempt quota.
- Whether fixed schedule slots gate start only or also cap the attempt deadline.
- Which actors may cancel, and under which reason codes.
- Whether school administrators may grade, beyond teacher-assignment authority.
- The authoritative disconnect-proof source and cutoff semantics.

No implementation or Neon mutation is authorized by this contract.
