# User Sessions — Implementation Specification

**Status:** Draft — awaiting review and explicit implementation approval  
**Target branch:** `feature/phase-54-48-database-foundation`  
**Scope:** Drizzle schema design and acceptance-test specification only.

## 1. Current repository mapping

The current Drizzle mapping in `src/schema/user-sessions.ts` contains:

- `id`, `user_id`, nullable `school_id`, and explicit `session_scope`
- `token_hash` (unique), `session_type`, and `session_data`
- `status`, `expires_at`, and `revoked_at`
- `last_activity_at`, `created_at`, and `updated_at`

The mapping includes a scope/school CHECK, user and school foreign keys, a composite `(school_id, user_id)` membership foreign key with `ON DELETE RESTRICT`, a status CHECK including `revoked`, and a status/revocation-timestamp consistency CHECK. It also defines indexes for user activity, school/status, and active-session expiry.

This is the current code mapping, not evidence that Development and Production have converged or that these columns and constraints exist on either live Neon branch. The runtime does not yet implement token issuance, hashing, verification, rotation, revocation workflows, or trusted actor propagation. No migration may be generated or applied until schema convergence and execution approval.

## 2. Target design

### Session scope

Support two scopes:

- `global`: `school_id IS NULL`.
- `school`: `school_id IS NOT NULL`.

The scope and school identifier must be protected by a database CHECK constraint.

### Identity and tenant integrity

- Retain the user foreign key.
- Retain the composite membership foreign key `(school_id, user_id)`.
- Preserve the existing school relationship where compatible with the reconciled schema.
- Require current active membership for every school-scoped request.

### Token lifecycle

Target capabilities:

- Store only a cryptographic token hash.
- Enforce uniqueness of the token hash.
- Never store bearer tokens in plaintext.
- Rotate tokens and invalidate their predecessors.
- Detect and audit reuse of invalidated tokens.
- Reject revoked sessions permanently.
- Reject expired sessions unless a trusted reauthentication flow creates a new valid session.

### Revocation

The proposed model uses:

- `status = revoked`
- `revoked_at` with the revocation timestamp.

The two values must remain consistent. A revoked session cannot be reactivated or renewed.

The existing status CHECK constraint must be reviewed and updated in the future implementation plan if `revoked` is adopted.

## 3. Runtime authorization

Every protected request must validate:

1. Session ownership and active lifecycle.
2. Expiration and revocation.
3. Current user status.
4. Requested school matches the session scope.
5. Current school status permits access.
6. Exact membership `(school_id, user_id)` exists and is active.
7. Current roles and effective permissions authorize the operation.

A global session never grants school-data access.

Switching schools creates a new school-scoped session after membership verification. It does not mutate the global session.

## 4. Legacy sessions

Sessions that cannot be securely validated under the new token model must not be assigned fabricated token hashes.

A controlled transition plan must invalidate unverifiable sessions and require fresh authentication. Historical records should be retained according to the audit and retention policy.

## 5. Acceptance tests

### Schema-level tests

1. Global scope requires a NULL school identifier.
2. School scope requires a non-NULL school identifier.
3. The composite membership foreign key contains both school and user columns.
4. Token hashes have a uniqueness constraint or unique index.
5. Revocation fields and status consistency are represented in the final schema.
6. Existing indexes and foreign keys are preserved where required.
7. The schema mapping does not claim compatibility with unreconciled live databases.

### Authorization integration tests

1. Global session cannot access school resources.
2. A session for school A cannot access school B.
3. Suspended or pending membership is rejected.
4. Removed membership is rejected.
5. Suspended or unavailable school is rejected.
6. Suspended user is rejected.
7. Expired session is rejected.
8. Revoked session is rejected permanently.
9. Expired or revoked session cannot be silently renewed.
10. Role and permission changes take effect on the next request.
11. Switching schools creates a separate session.
12. Duplicate token hashes are rejected.
13. Token rotation invalidates the previous token.
14. Reuse of an invalidated token is detected and audited.
15. Cross-user or cross-school membership references are rejected.

## 6. Required implementation gates

Before implementation:

- Reconcile Development and Production columns, types, defaults, constraints, and indexes.
- Confirm the final school status values from the live schemas.
- Decide exact token generation, hashing, rotation, and refresh procedures.
- Decide session expiration policy and legacy-session transition timing.
- Review the final Drizzle diff and tests.

No migration generation, database writes, RLS changes, grants, or production changes are authorized by this specification.

## 7. Completion criteria

Implementation is complete only after:

- Drizzle schema tests pass.
- Authorization integration tests pass.
- Development and Production target schemas are reconciled.
- The migration plan is reviewed separately.
- The user explicitly approves any code or database execution.
