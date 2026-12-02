# User Sessions — Development / Production Schema Reconciliation

**Status:** Review document — no database or application changes authorized  
**Project:** Neon `ExamSchool` (`bold-sun-98129193`)  
**Database:** `neondb`  
**Branches inspected:** `development` and `production`  
**Target code branch:** `feature/phase-54-48-database-foundation`

## 1. Purpose and safety boundary

This document records the live schema differences observed for `public.user_sessions` and proposes a safe path to a common target.

This is not a migration and does not authorize DDL, DML, migration generation, migration execution, RLS changes, grants, or application-code changes. Production remains untouched.

## 2. Live inspection findings

Both branches had 10 columns, 3 ordinary indexes, no user_sessions triggers, and zero rows at the time of inspection.

| Property                | Development                            | Production                  |
| ----------------------- | -------------------------------------- | --------------------------- |
| `id`                    | uuid, NOT NULL, generated UUID default | Same                        |
| `user_id`               | uuid, NOT NULL                         | Same                        |
| `school_id`             | uuid, NOT NULL                         | uuid, nullable              |
| `session_type`          | varchar, NOT NULL                      | Same                        |
| `session_data`          | jsonb, NOT NULL, default `{}`          | Same                        |
| `status`                | varchar, NOT NULL, default `active`    | Same                        |
| `expires_at`            | timestamptz, nullable                  | Same                        |
| `last_activity_at`      | timestamptz, NOT NULL, default now()   | Same                        |
| `created_at`            | timestamptz, NOT NULL, default now()   | Same                        |
| `updated_at`            | timestamptz, NOT NULL, default now()   | Same                        |
| Composite membership FK | Present                                | Absent                      |
| School FK               | Present, ON DELETE RESTRICT            | Present, ON DELETE RESTRICT |
| User FK                 | Present, ON DELETE CASCADE             | Same                        |
| Status CHECK            | active, completed, expired, cancelled  | Same                        |
| Session type CHECK      | Non-empty trimmed value                | Same                        |
| Indexes                 | user, school, active expiry            | Same                        |
| Triggers                | None                                   | None                        |
| Rows at inspection      | 0                                      | 0                           |

The composite FK in Development is:

`(school_id, user_id) REFERENCES school_members(school_id, user_id) ON DELETE CASCADE`.

The three ordinary indexes are:

- `idx_user_sessions_user(user_id, status, last_activity_at DESC)`
- `idx_user_sessions_school(school_id, status)`
- `idx_user_sessions_expiry(expires_at)` for active sessions with a non-NULL expiry.

## 3. Related integrity facts

The inspected branches both enforce:

- `school_members.status`: active, suspended, pending.
- `schools.status`: active, suspended, pending.
- `users.status`: active, suspended.
- `school_members` has a unique key on `(school_id, user_id)`.

These checks support a school-scoped session design, but database constraints alone do not establish that membership is currently active. Runtime authorization must re-check membership and account/school state.

## 4. Reconciliation recommendations

### R1 — Adopt one nullable school_id model with explicit scope

**Recommendation:** The common target should support global and school sessions:

- `global` requires `school_id IS NULL`.
- `school` requires `school_id IS NOT NULL`.

Add an explicit `session_scope` column and a CHECK constraint tying it to `school_id`. Do not rely on a nullable column alone: PostgreSQL composite foreign keys use MATCH SIMPLE by default, so a NULL key component bypasses the composite FK check.

This means Development's current NOT NULL rule must eventually be changed, while Production's nullable field must gain the explicit scope invariant.

### R2 — Preserve tenant membership integrity

**Recommendation:** Keep the composite membership FK for school-scoped sessions in the common target. It prevents a session from pairing a school with a user who is not a member of that school.

The global-scope NULL case must be handled by the explicit scope CHECK. Runtime must additionally require membership status = active.

### R3 — Revisit ON DELETE CASCADE before adoption

Development currently cascades membership deletion into session deletion. This can erase session lifecycle records and undermine auditability.

**Recommendation:** Do not copy this cascade into the common target without a retention design. Prefer a lifecycle that revokes or invalidates sessions when membership is removed, while preserving historical session/audit evidence. Evaluate RESTRICT or an independent append-only audit record and define deletion semantics before choosing the final FK action.

### R4 — Add token lifecycle fields only after security design

The target design anticipates `token_hash`, `revoked_at`, and permanent revocation. Neither live branch currently has these fields.

Before implementation, define token entropy, hashing/pepper key management, rotation, reuse detection, and audit events. Never store bearer tokens in plaintext or fabricate hashes for legacy sessions.

### R5 — Resolve status semantics

Both branches currently permit only `active`, `completed`, `expired`, and `cancelled`.

The proposed `revoked` state is not yet present. Before changing the CHECK constraint, define the distinct meanings of cancellation and revocation and ensure every service consuming session status is compatible. Keep `revoked_at` and status mutually consistent if the revoked state is adopted.

### R6 — Define expiry policy

Both branches allow `expires_at IS NULL`. Do not invent fixed durations during schema reconciliation.

Define configurable expiry policy by session scope and authentication method, including renewal rules. Decide whether non-expiring sessions are prohibited or permitted only for explicitly approved session classes.

## 5. Proposed common target (not yet implemented)

| Area          | Proposed target                                                           |
| ------------- | ------------------------------------------------------------------------- |
| Scope         | Explicit `session_scope` = global or school                               |
| School ID     | Nullable, constrained by scope                                            |
| User FK       | Retain                                                                    |
| School FK     | Retain if still useful and non-redundant after final FK review            |
| Membership FK | Composite `(school_id,user_id)`, with reviewed deletion behavior          |
| Token         | Unique cryptographic `token_hash`, no plaintext                           |
| Revocation    | Explicit lifecycle semantics and timestamp                                |
| Expiry        | Configurable policy, explicitly defined                                   |
| Authorization | Runtime re-check of session, user, school, membership, roles, permissions |
| Audit         | Preserve lifecycle and revocation evidence                                |

## 6. Required decisions before implementation

1. Confirm the common scope model: global and school.
2. Approve membership deletion behavior that preserves audit evidence.
3. Approve exact status semantics, including whether `revoked` is a separate status.
4. Approve token hash and key-rotation design.
5. Approve expiry and renewal policy.
6. Approve legacy-session cutover behavior.
7. Review the final schema diff and test plan before code changes.

## 7. Implementation gates

1. Record approval of the target model.
2. Prepare the Drizzle schema change and tests on the feature branch only.
3. Review generated schema differences without applying migrations.
4. Reconcile Development and Production migration plans separately.
5. Test on an isolated Neon branch before any live database change.
6. Obtain separate explicit approval for each database execution target.
7. Production changes require their own explicit approval and verified rollback plan.

## 8. Actions explicitly not performed

- No SQL DDL or DML was executed.
- No Neon branch was modified, reset, or created.
- No migrations were generated or run.
- No RLS, grants, roles, functions, or triggers were changed.
- No Drizzle schema or application code was changed.
- No PR was merged.

This document records observed differences and recommendations only.
