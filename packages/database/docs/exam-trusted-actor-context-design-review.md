# Exam Lifecycle — Trusted Actor Context Design Review

**Status:** Design/reconciliation note — no application implementation or
database changes authorized
**Reviewed ref:** `review/phase-54-49-exam-answer-reconciliation`
**Reviewed head:** `43cd461324d525f339cc10634e6b141e60a433a1`

## 1. Findings from the current repository

The current branch does not yet contain an implemented authentication/session
request path:

-  `apps/api/src/app.module.ts` registers only the health controller.
-  `apps/api/src/main.ts` starts the Nest application but does not register
  authentication, session, or authorization middleware/guards.
-  `apps/worker/src/index.ts` is a scaffold and registers no jobs.
-  `apps/telegram-bot/src/index.ts` only starts a bot and replies to `/start`;
  it does not establish a platform actor identity.
-  `packages/authorization/src/index.ts` defines an in-process
  `AuthorizationContext` and a permission-array membership check. This is not a
  database-verifiable identity assertion.
-  `packages/database/src/client.ts` creates a pooled `postgres` client and
  Drizzle instance. It exposes no transaction wrapper, checked-out-connection
  API, or transaction-scoped actor-context setup.
-  `packages/database/src/schema/user-sessions.ts` maps `token_hash`,
  `session_scope`, and revocation fields, but the mapping alone does not define
  token issuance, hashing, verification, rotation, or trusted request
  propagation.

The existing user-session design documents also record Development/Production
schema drift and explicitly require a separate implementation/migration
approval. Their older baseline descriptions should not be treated as evidence of
the current runtime authentication implementation.

## 2. Security conclusion

There is currently no verified path from an HTTP bearer token or Telegram update
to a database-trusted actor context. Consequently:

1.  Do not expose `start_exam_attempt`, submission, grading, cancellation,
   expiry, or generic transition functions to `app_runtime` yet.
2.  Do not treat `AuthorizationContext.userId`, `schoolId`, `membershipId`,
   permissions, or a caller-set PostgreSQL custom setting as proof of identity.
3.  Do not add a generic `set_actor(user_id, school_id)` function that accepts
   caller-selected identity.
4.  Do not implement audit-chain append or lifecycle mutations until actor
   verification and transaction binding are designed and tested together.

## 3. Required request-to-database trust boundary

The eventual flow must be a single explicit pipeline:

1.  The API extracts the bearer secret and hashes it using the exact, approved
   token-hash algorithm/key strategy.
2.  The authentication boundary resolves the hash to one session and validates
   session status, expiry, revocation, user status, scope, school status, and
   current membership.
3.  For school-scoped operations, the requested school must equal the session's
   bound school; current role/effective permissions and the exact teacher
   assignment or student enrollment are checked from database state.
4.  The API checks out one physical PostgreSQL connection and begins one
   transaction.
5.  The API establishes a database-verifiable, transaction-bound actor
   assertion. A user ID, membership ID, permission list, or ordinary GUC value
   supplied without cryptographic verification is insufficient.
6.  Protected database functions verify the assertion, bind it to the current
   transaction/request, and re-check mutable session and tenant state before
   acting.
7.  The lifecycle mutation, security event, chain entry, and chain-head update
   occur in that same transaction.
8.  Commit/rollback ends the transaction-scoped identity. No actor context may
   leak to the next borrower of a pooled connection.

The design must specify how transaction identity is bound, how assertion
expiry/replay is handled, how secrets/keys are rotated, and how failures clear
or invalidate context. It must not assume that a pooled ORM call automatically
pins all statements to one connection; that behavior must be verified for the
selected transaction API.

## 4. Candidate assertion patterns to evaluate (not selected)

### A. Signed short-lived actor assertion

The API validates the bearer session, then signs a canonical assertion
containing at least the session ID, actor ID, scope, school ID (nullable only
for global scope), request/correlation ID, issued-at, expiry, and a unique
nonce.

A narrowly privileged database verifier validates the signature using a
verification secret/key unavailable to `app_runtime`, checks expiry and
replay/transaction binding, then establishes transaction-local context.
Protected functions still re-check session, user, school, membership, role, and
resource-specific authority.

This pattern is only acceptable after deciding:
-  HMAC vs asymmetric signatures and exact algorithm/canonical encoding;
-  where signing/verification keys live and how they rotate;
-  how a request assertion is bound to one transaction and cannot be replayed in
  another;
-  whether required crypto support exists in the target PostgreSQL environment;
-  how the verifier's owner and execution privileges are isolated.

### B. Database-side bearer-session resolution

The API passes the bearer secret only to a narrowly scoped database
authentication function over TLS. The database hashes/resolves it, validates
current session and membership state, and creates transaction-bound actor
context without accepting caller-supplied actor identifiers.

This avoids trusting an API-supplied user ID, but requires a careful review of
secret handling, database function boundaries, token hashing/pepper custody,
error leakage, and connection pinning.

Neither pattern is approved or implemented by this note. Do not combine them
casually or fall back to unsigned custom settings.

## 5. Connection and transaction requirements

-  Use an explicit transaction API that pins all statements to one physical
  connection.
-  Set context only after transaction start and only through the verified
  bootstrap path.
-  Prefer transaction-local context; session-level settings are prohibited for
  request identity.
-  The first protected operation must fail closed if context is missing,
  malformed, expired, invalidly signed, or associated with a different
  transaction.
-  A transaction must not be able to switch actor or school midway.
-  Context must be unusable after commit/rollback and by the next pool borrower.
-  Any retry must establish a fresh transaction and fresh validated context.
-  Verify behavior under pool reuse, transaction errors, cancellation, timeout,
  and connection loss.

## 6. Acceptance tests required before any lifecycle function is exposed

1.  Caller-supplied user/school/member IDs cannot impersonate another actor.
2.  Unsigned or incorrectly signed context is rejected.
3.  Expired and replayed assertions are rejected.
4.  An assertion cannot be reused in a second transaction or connection.
5.  Context cannot be changed after first establishment in a transaction.
6.  Pooled connection reuse never leaks actor or school context.
7.  Missing context fails closed for every protected function.
8.  Revoked, expired, completed, or otherwise inactive sessions are rejected.
9.  User suspension, school suspension, and membership suspension/removal take
   effect on the next protected operation.
10.  A global session cannot access school data.
11.  A school-A session cannot access school B.
12.  A student cannot act for another enrollment or student.
13.  A teacher cannot act outside the exact active teacher assignment.
14.  Telegram worker and school-admin executor cannot impersonate a student or
    teacher.
15.  Direct writes to attempts, answers, marks, security events, and chain
    entries are denied to runtime roles.
16.  Lifecycle change, event append, chain append, and chain-head update roll
    back together when any stage fails.
17.  Concurrent requests preserve quota, attempt-state, and chain-sequence
    invariants.

## 7. Next repository work

Before implementation, inspect and record:

-  the actual token issuance and verification code (currently not present in the
  reviewed API scaffold);
-  the exact token-hash algorithm and key custody (not established by the
  current schema mapping);
-  the chosen Drizzle/postgres transaction API and physical-connection pinning
  guarantees;
-  Neon/PostgreSQL crypto extension availability and protected key-storage
  options;
-  the final session lifecycle/status and legacy-session cutover decisions;
-  actual role inventory, grants, function owners, and RLS state using a
  separately authorized read-only Neon inspection.

After those facts are established, write a decision record selecting one
trust-boundary pattern and threat model. Only then implement it in disposable
PostgreSQL and add the acceptance tests above.

## 8. Safety record

This review changed documentation on the GitHub review branch only. It did not
run SQL against Neon, alter any Neon branch, generate or execute migrations,
change roles/grants/RLS/functions/triggers, merge the PR, or deploy the
application.
