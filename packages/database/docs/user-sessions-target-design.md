# User session target design

**Status:** Approved target design; implementation and database migration are not yet applied.

**Scope:** PR2 database-foundation documentation and schema planning only. This document does not authorize or perform Neon DDL/DML, SQL execution, migration generation/application, RLS changes, grants, or production changes.

## 1. Session scopes

The target model supports two explicit scopes:

- `global`: `school_id IS NULL`. It authenticates the account and may access account-level functions only. It never grants access to school data.
- `school`: `school_id IS NOT NULL`. It is bound to exactly one school and one user. It is usable only while the user, session, school, and that user's membership in that school are all valid.

If an explicit `session_scope` column is introduced, enforce the exact invariant:

```sql
CHECK (
  (session_scope = 'global' AND school_id IS NULL)
  OR
  (session_scope = 'school' AND school_id IS NOT NULL)
)
```

If the final reconciled schema does not add `session_scope`, the scope may be inferred from `school_id IS NULL/NOT NULL`; do not infer scope from a client-provided value.

## 2. Tenant integrity

For school-scoped rows, retain a composite foreign key:

```sql
FOREIGN KEY (school_id, user_id)
  REFERENCES school_members (school_id, user_id)
```

The referenced pair is backed by the existing unique key on `school_members(school_id, user_id)`. PostgreSQL's default MATCH SIMPLE behavior means a composite FK is not checked when a referencing component is NULL; therefore the scope CHECK above is mandatory when `session_scope` is present. A nullable `school_id` alone must never be treated as sufficient authorization.

The FK proves membership-row existence, not that membership is active. Runtime authorization must also check the membership's current status (the inspected schema currently uses `active`, `suspended`, and `pending`) and current school status. Exact school-status values must be confirmed against the reconciled schema before implementation; do not guess them.

## 3. Runtime authorization

On every school-scoped request, validate all of the following against current database state:

1. Session exists, belongs to the authenticated user, is active, and has not expired or been revoked.
2. User account is active.
3. The session's school is the requested school and is currently permitted to operate.
4. The user's membership for that exact `(school_id, user_id)` pair exists and is active.
5. The user's current roles and effective permissions authorize the requested operation.

A global session can initiate a separately authorized school-context transition, but the transition must verify active membership and create a new school-scoped session. It must not mutate the global session into a school session. Switching schools creates another independently revocable session.

## 4. Revocation, expiry, and token handling

- Logout, user revocation, and administrator revocation make the session permanently unusable.
- Revoked sessions cannot be reactivated or renewed.
- Expired sessions are rejected. Renewal requires a valid reauthentication/refresh path and must not silently revive an expired or revoked session.
- Persist only a cryptographic hash of the bearer secret, never the plaintext token. Enforce uniqueness for the token hash and the session identifier.
- Token rotation must invalidate the prior token. Reuse of an invalidated token must be detectable and recorded as a security event.
- Keep an immutable audit trail for session creation, scope transition, rotation, logout, expiry, and administrative revocation.

The current baseline schema does not yet expose all of these lifecycle fields/behaviors. Their exact columns, indexes, and trusted write paths must be designed together after Development/Production schema reconciliation; do not repurpose `session_data` as an undocumented token store.

## 5. Required acceptance tests

1. A global session cannot read or mutate any school-scoped resource.
2. A user with a session for school A cannot access school B.
3. A school-scoped session is rejected after its membership becomes suspended, pending, or is removed.
4. A school-scoped session is rejected when its school is suspended or otherwise unavailable.
5. Expired and revoked sessions are rejected on every request.
6. A revoked session cannot be reactivated; an expired session cannot be renewed without valid reauthentication.
7. Switching from school A to school B creates a separate B-scoped session; revoking either session does not silently revoke or reactivate the other.
8. A role/permission change takes effect on the next request.
9. A global-to-school transition creates a new session only after membership verification; the global session remains global.
10. Duplicate session identifiers or token hashes are rejected.
11. Rotation invalidates the previous token; attempted reuse is detected and audited.
12. Composite tenant integrity prevents a session from referencing a membership belonging to a different user or school.

## 6. Current baseline limitation and implementation gate

The current PR2 Drizzle mapping models `user_sessions.school_id` as NOT NULL and has no explicit `session_scope`, `token_hash`, or `revoked_at` field. The inventory also records Development/Production drift for this table. Updating the mapping to the target before reconciling both live schemas would make the mapping claim columns/constraints that do not yet exist and could create unsafe migration output.

Therefore this approved PR2 step records the target and its acceptance criteria, but deliberately does not alter the current table mapping or generate migrations. The next implementation change must follow a separately reviewed, read-only Development/Production column-and-constraint reconciliation, then update the Drizzle mapping and tests to the agreed converged target. No Neon changes are included.
