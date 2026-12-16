# Exam Lifecycle — Trusted Actor Context Design Review

**Status:** Design/reconciliation note — no application implementation or database changes authorized
**Reviewed ref:** `review/phase-54-49-exam-answer-reconciliation`
**Reviewed head:** `43cd461324d525f339cc10634e6b141e60a433a1`

## 1. Findings from the current repository

The current branch does not yet contain an implemented authentication/session request path:

- `apps/api/src/app.module.ts` registers only the health controller.
- `apps/api/src/main.ts` starts Nest but does not register authentication, session, or authorization middleware/guards.
- `apps/worker/src/index.ts` is a scaffold and registers no jobs.
- `apps/telegram-bot/src/index.ts` only starts a bot and replies to `/start`; it does not establish a platform actor identity.
- `packages/authorization/src/index.ts` defines an in-process `AuthorizationContext` and permission-array check, not a database-verifiable identity assertion.
- `packages/database/src/client.ts` creates a pooled postgres client and Drizzle instance; it exposes no transaction wrapper, checked-out-connection API, or transaction-scoped actor-context setup.
- `packages/database/src/schema/user-sessions.ts` maps `token_hash`, `session_scope`, and revocation fields, but does not define token issuance, hashing, verification, rotation, or trusted request propagation.

Existing session-design documents record Development/Production schema drift and require separate implementation/migration approval. Their older baseline descriptions are not evidence of the current runtime authentication implementation.

## 2. Security conclusion

There is currently no verified path from an HTTP bearer token or Telegram update to a database-trusted actor context. Therefore:

1. Do not expose `start_exam_attempt`, submission, grading, cancellation, expiry, or generic transition functions to `app_runtime`.
2. Do not treat `AuthorizationContext.userId`, `schoolId`, `membershipId`, permissions, or a caller-set PostgreSQL custom setting as proof of identity.
3. Do not add a generic `set_actor(user_id, school_id)` function that accepts caller-selected identity.
4. Do not implement audit-chain append or lifecycle mutations until actor verification and transaction binding are designed and tested together.

## 3. Required request-to-database trust boundary

The eventual flow must be explicit and atomic:

1. The API extracts the bearer secret and hashes it using the exact approved token-hash algorithm/key strategy.
2. The authentication boundary resolves the hash to one session and validates session status, expiry, revocation, user status, scope, school status, and current membership.
3. For school-scoped operations, the requested school must equal the session's bound school; current role/effective permissions and the exact teacher assignment or student enrollment are checked from database state.
4. The API checks out one physical PostgreSQL connection and begins one transaction.
5. The API establishes a database-verifiable, transaction-bound actor assertion. A user ID, membership ID, permission list, or ordinary GUC supplied without cryptographic verification is insufficient.
6. Protected database functions verify the assertion, bind it to the current transaction/request, and re-check mutable session and tenant state before acting.
7. The lifecycle mutation, security event, chain entry, and chain-head update occur in that same transaction.
8. Commit/rollback ends the transaction-scoped identity. No actor context may leak to the next borrower of a pooled connection.

The design must specify transaction identity binding, assertion expiry/replay, key rotation, and failure cleanup. Do not assume a pooled ORM call pins all statements to one connection; verify that guarantee for the selected transaction API.

## 4. Candidate assertion patterns (not selected)

### A. Signed short-lived actor assertion

The API validates the bearer session, then signs a canonical assertion containing at least session ID, actor ID, scope, school ID (nullable only for global scope), request/correlation ID, issued-at, expiry, and a unique nonce.

A narrowly privileged database verifier validates the signature using a key unavailable to `app_runtime`, checks expiry and replay/transaction binding, then establishes transaction-local context. Protected functions still re-check session, user, school, membership, role, and resource-specific authority.

Before accepting this pattern, decide:

- HMAC vs asymmetric signatures and exact algorithm/canonical encoding.
- Key custody and rotation.
- Binding to one transaction and prevention of cross-transaction replay.
- Required PostgreSQL crypto support.
- Verifier ownership and execution privileges.

### B. Database-side bearer-session resolution

The API passes the bearer secret only to a narrowly scoped database authentication function over TLS. The database hashes/resolves it, validates current session and membership state, and creates transaction-bound actor context without accepting caller-supplied actor identifiers.

This avoids trusting an API-supplied user ID, but requires review of secret handling, database function boundaries, token hashing/pepper custody, error leakage, and connection pinning.

Neither pattern is approved or implemented. Do not combine them casually or fall back to unsigned custom settings.

## 5. Connection and transaction requirements

- Use an explicit transaction API that pins all statements to one physical connection.
- Set context only after transaction start and only through the verified bootstrap path.
- Prefer transaction-local context; session-level settings are prohibited for request identity.
- Protected operations fail closed when context is missing, malformed, expired, invalidly signed, or associated with another transaction.
- A transaction cannot switch actor or school midway.
- Context is unusable after commit/rollback and by the next pool borrower.
- Every retry establishes a fresh transaction and fresh validated context.
- Verify pool reuse, transaction errors, cancellation, timeout, and connection loss.

## 6. Acceptance tests before lifecycle functions are exposed

1. Caller-supplied user/school/member IDs cannot impersonate another actor.
2. Unsigned or incorrectly signed context is rejected.
3. Expired and replayed assertions are rejected.
4. An assertion cannot be reused in a second transaction or connection.
5. Context cannot be changed after first establishment in a transaction.
6. Pooled connection reuse never leaks actor or school context.
7. Missing context fails closed for every protected function.
8. Revoked, expired, completed, or otherwise inactive sessions are rejected.
9. User, school, and membership suspension/removal take effect on the next protected operation.
10. A global session cannot access school data; a school-A session cannot access school B.
11. A student cannot act for another enrollment or student.
12. A teacher cannot act outside the exact active teacher assignment.
13. Telegram worker and school-admin executor cannot impersonate a student or teacher.
14. Runtime roles cannot directly write attempts, answers, marks, security events, or chain entries.
15. Lifecycle change, event append, chain append, and chain-head update roll back together if any stage fails.
16. Concurrent requests preserve quota, attempt-state, and chain-sequence invariants.

## 7. Next repository work

Before implementation, inspect and record:

- Actual token issuance and verification code (currently absent from the reviewed API scaffold).
- Exact token-hash algorithm and key custody (not established by the schema mapping).
- Chosen Drizzle/postgres transaction API and physical-connection pinning guarantees.
- Neon/PostgreSQL crypto extension availability and protected key-storage options.
- Final session lifecycle/status and legacy-session cutover decisions.
- Actual role inventory, grants, function owners, and RLS state through separately authorized read-only Neon inspection.

After these facts are established, write a decision record selecting one trust-boundary pattern and threat model. Only then implement it in disposable PostgreSQL and add the acceptance tests above.

## 8. Safety record

This review changed documentation on the GitHub review branch only. It did not run SQL against Neon, alter any Neon branch, generate or execute migrations, change roles/grants/RLS/functions/triggers, merge the PR, or deploy the application.
