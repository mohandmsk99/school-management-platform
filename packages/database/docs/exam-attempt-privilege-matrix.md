# Exam Attempt Privilege Matrix

Status: candidate authorization design for review only. This document does not
create PostgreSQL roles, grants, revokes, policies, or functions and does not
authorize changes to either shared Neon branch.

Review ref: `review/phase-54-49-exam-answer-reconciliation`.

## 1. Security objectives

- A student can start and submit only their own attempt for an active enrollment.
- A teacher can inspect and grade only attempts for exams within the teacher's
  active assignment and school scope.
- No application client can directly insert attempts, rewrite attempt identity,
  alter the deadline snapshot, set earned marks, or change lifecycle status.
- Expiry and disconnect finalization are performed only by trusted server paths.
- Telegram processing has no exam lifecycle or grading authority.
- Every privileged lifecycle action is recorded in the approved append-only
  audit stream.
- No runtime principal owns protected tables, bypasses RLS, or inherits
  administrative/migration privileges.

## 2. Candidate principals

These are logical target principals. Their existence and exact Neon role
attributes must be verified during the separate live-role inventory; this
document does not assume they already exist.

<!-- prettier-ignore -->
| Principal | Purpose | Exam lifecycle authority |
| --- | --- | --- |
| `neondb_owner` | Schema/migration owner | No routine runtime access; used only for reviewed migrations |
| `app_runtime` | API request runtime | Execute narrowly scoped student/teacher lifecycle entry points; no direct lifecycle-table writes |
| `exam_worker` | Trusted scheduled/background processing | Execute due-expiry and server-side recovery entry points only |
| `telegram_worker` | Per-school Telegram intake/outgoing messages | No attempt, answer, grading, or schedule mutation authority |
| `school_admin_executor` | Existing school-member role-integrity path | No exam lifecycle or grading authority |
| `exam_lifecycle_executor` | Candidate NOLOGIN owner of narrowly scoped lifecycle SECURITY DEFINER functions | Minimum table privileges needed by those functions; never granted to users or app sessions |
| `audit_writer` | Candidate NOLOGIN append-only audit writer | Append approved audit events only; no update/delete or broad table access |

Do not merge these logical principals merely to reduce role count. If an existing
service role is proposed to serve multiple purposes, document the exact
privilege intersection and prove that it cannot exceed this matrix.

## 3. Operation matrix

<!-- prettier-ignore -->
| Operation | Permitted entry point | Required authorization | Direct table privilege |
| --- | --- | --- | --- |
| Start attempt | `start_exam_attempt` | Active school, published exam, valid availability/schedule, active teacher assignment, active student membership/role, exact active enrollment, quota check | No app INSERT |
| Read own attempt | Scoped API query/view | Authenticated student owns the attempt and enrollment | SELECT only through tenant/owner-scoped policy or view |
| Read class attempts | Scoped API query/view | Active teacher assignment for the same school/class/year | No cross-school SELECT |
| Submit attempt | `submit_exam_attempt` | Student owns the in-progress attempt; deadline has not passed | No app UPDATE |
| Disconnect finalization | `finalize_disconnected_attempt` | Trusted server has verified disconnect/recovery condition and uses only server-persisted answers | No client UPDATE |
| Expire attempt | `expire_due_exam_attempts` | `exam_worker` only; database time confirms deadline passed | No worker direct UPDATE |
| Grade attempt | `grade_exam_attempt` | Trusted server path; teacher must own the active assignment or another explicitly approved grading authority must be verified | No app UPDATE of marks/status |
| Cancel attempt | `cancel_exam_attempt` | Reserved until cancellation policy and actor scope are approved; system cancellation must use a separate trusted reason | No client UPDATE |
| Change scoring policy | Existing settings operation | Authorized teacher before first attempt; DB lock rejects change afterward | No bypass of scoring-policy trigger |
| Change fixed schedule | Existing schedule operation | Authorized scheduler before first attempt; parent-exam lock and overlap rule apply | No bypass of schedule guard |

The current generic `transition_exam_attempt` candidate accepts a target status
and optional earned marks. It must not be granted to `app_runtime`,
`exam_worker`, students, teachers, or school administrators as a general
transition API. Replace it with narrow operation-specific entry points, or
retain it as an unexposed internal helper callable only by the lifecycle
executor.

## 4. Required function properties

Any SECURITY DEFINER function must:

1. Be owned by the dedicated NOLOGIN `exam_lifecycle_executor`, not by
   `neondb_owner`, a login role, or a user-facing role.
2. Set a fixed safe `search_path` and schema-qualify every non-catalog object.
3. Validate the authenticated actor and current school/membership/assignment
   inside the function; never trust a caller-supplied school or member ID alone.
4. Recheck the attempt's immutable school, exam, student, enrollment, question
   version, and lifecycle state before acting.
5. Use the same lock order as attempt creation and schedule mutation.
6. Write the audit event in the same database transaction as the state change.
7. Expose only the minimum EXECUTE grant needed for the intended API/worker
   principal.
8. Fail closed when actor context, tenant context, or required membership data
   is absent.

For the current first-release question types (single-correct MCQ and
true/false), grading should be computed from immutable presented-question and
option snapshots plus server-persisted answers. Do not accept client-supplied
earned marks. If manual grading is ever added, it requires a separate
authorization and audit design.

## 5. RLS and direct privilege requirements

- All tenant-facing attempt, answer, presented-question, and schedule reads must
  be constrained by school and actor scope.
- Runtime roles must have `BYPASSRLS = false`; no user-facing or worker role may
  own protected tables.
- `app_runtime` must not have direct INSERT, UPDATE, or DELETE on
  `exam_attempts`.
- `app_runtime` must not update `student_answers` except through the
  validated answer-save operation that checks the active attempt and presented
  question/option.
- `exam_worker` must not have broad direct UPDATE on attempts; it may execute
  only the due-expiry/recovery function.
- `telegram_worker` must not have SELECT/INSERT/UPDATE/DELETE on exam attempts,
  answers, question snapshots, or grading data.
- `school_admin_executor` must retain only the approved school-membership
  integrity privileges; it is not a general school-admin runtime role.
- `exam_lifecycle_executor` must not be granted to another role and must not
  have `BYPASSRLS`.
- `audit_writer` must append only. Updates/deletes to audit events are denied;
  retention/archival is a separate controlled process.
- `PUBLIC` receives no EXECUTE on privileged lifecycle functions and no direct
  access to protected tables.

The exact GRANT/REVOKE statements are intentionally deferred until the live
role/grant/RLS inventory and ownership model are reconciled.

## 6. Audit contract

Each start, submission, disconnect finalization, expiry, grading, cancellation,
scoring-policy change, and schedule change must produce an immutable event
containing at least:

- school and actor identity (user/member or explicit system principal);
- action and target attempt/exam identity;
- server timestamp and correlation/request identifier;
- previous and resulting state;
- reason/source for system actions;
- grading result and scoring-policy snapshot where applicable.

The audit insert and lifecycle mutation must commit or roll back together.
Application logs alone are not a substitute for the database audit record.
The current `audit_logs` mapping is not yet sufficient evidence that the full
append-only chain, actor context, and hash/sequence requirements are enforced;
integration with the approved security audit design remains a release gate.

## 7. Required privilege acceptance tests

1. `app_runtime` cannot directly INSERT, UPDATE, or DELETE an attempt.
2. A student cannot start an attempt for another student's enrollment.
3. A student cannot read or submit another student's attempt.
4. A teacher cannot inspect or grade an exam outside their active assignment.
5. A teacher cannot change marks, deadline, enrollment identity, or question
   snapshots by direct SQL.
6. `app_runtime` cannot call a generic transition helper to grade or cancel.
7. Only `exam_worker` can finalize due expiry, and early expiry is rejected.
8. Disconnect finalization uses only answers persisted before the server cutoff.
9. `telegram_worker` cannot read or mutate exam/attempt/answer data.
10. `school_admin_executor` cannot grade, submit, or cancel attempts.
11. Cross-school calls fail even when the caller knows another school's UUID.
12. Every successful privileged mutation writes exactly one corresponding
    append-only audit event; a failed mutation writes none.
13. Runtime roles cannot bypass RLS or inherit migration-owner privileges.
14. Revoking an actor's membership/assignment takes effect on the next protected
    operation.

## 8. Decisions still explicitly open

- Cancelled attempts currently consume quota in the candidate SQL. This remains
  a proposed anti-abuse default, not a finalized product decision.
- The candidate fixed-schedule rule gates attempt start but does not shorten a
  per-attempt duration. Confirm this before production migration.
- Define whether a teacher may cancel an in-progress attempt, whether a school
  administrator may cancel it, and which system reasons permit cancellation.
- Define the precise teacher/school-admin grading authority if grading is
  later expanded beyond automatic MCQ/true-false.

## 9. Safety boundary

This matrix is design documentation only. No role, grant, revoke, RLS policy,
function, trigger, migration, or Neon setting is created or changed by it.
Before any implementation, inspect actual Development and Production role
attributes, memberships, ownership, grants, default privileges, RLS state, and
function owners; then review the complete SQL and disposable PostgreSQL
acceptance results. Shared Neon execution still requires separate explicit
approval.
