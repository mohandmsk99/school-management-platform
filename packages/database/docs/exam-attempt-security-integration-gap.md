# Exam Attempt Security Integration Gap

Status: read-only repository reconciliation. This is not an implementation
plan approval and does not authorize Neon changes.

## 1. Findings from the current review branch

The current branch contains the approved security audit-chain design in
`exam-attempt-lifecycle-api-contract.md`, but its database implementation is
not present in the reviewed source tree.

The inspected repository tree contains:

- `public.audit_logs` Drizzle mapping.
- No Drizzle mappings for `security_events`,
  `security_log_chains`, or `security_log_chain_entries`.
- No chain append procedure, chain-head update procedure, or integrity
  verification job found in the reviewed database SQL/schema paths.
- The existing `audit_logs` mapping is an ordinary event-style table mapping;
  it does not represent the approved sequence/hash chain.

The current authorization package defines
`AuthorizationContext` as a TypeScript object with `userId`, `schoolId`,
`membershipId`, and a list of permissions. Its `hasPermission` function
checks only whether a permission string is present in that object. This is an
in-process predicate, not proof of an authenticated database principal.

The database client creates a pooled PostgreSQL connection and Drizzle client.
The inspected client does not establish a transaction-scoped, anti-spoofing
actor context or show a trusted database identity propagation mechanism.

The candidate `start_exam_attempt` function accepts school, exam, and
enrollment UUIDs. Those values identify the requested target; they do not
prove that the caller is the student who owns the enrollment. The candidate
function must not be exposed until trusted actor resolution and ownership
validation are implemented and tested.

## 2. Consequences

1. Do not grant application access to the current generic
   `transition_exam_attempt` function.
2. Do not implement lifecycle SECURITY DEFINER functions by trusting a
   caller-settable custom PostgreSQL setting without a demonstrated trusted
   propagation boundary.
3. Do not route lifecycle events into `audit_logs` as a substitute for the
   approved security chain.
4. Do not create a competing sequence counter or hash fields in
   `security_events`.
5. Do not assume the approved security chain tables already exist in either
   Neon branch. The historical inventory reported 27 public tables and did
   not include those chain tables; confirm with a fresh read-only catalog
   inspection before any implementation proposal.
6. Keep all lifecycle entry points unexposed until actor context, chain
   append, and transactional atomicity have working disposable-PostgreSQL
   acceptance tests.

## 3. Required next design work

### A. Trusted actor context

Document and test the complete path:

1. Authenticate the bearer/session token in the API.
2. Resolve its token hash to an active, unexpired, unrevoked session.
3. Resolve the current user and exact active school membership.
4. Begin a database transaction on one checked-out pooled connection.
5. Establish actor/session/school context through a trusted mechanism that
   cannot be forged by an untrusted SQL caller or leaked across pooled
   transactions.
6. Have each protected function independently re-check session validity,
   membership, school status, and operation-specific assignment/enrollment.
7. Clear or transactionally scope all context so it cannot bleed into the next
   pooled request.

A client-supplied user ID, school ID, membership ID, permission array, or
custom session variable is not by itself trusted identity. The implementation
must prove how the database distinguishes context established by the
authenticated server from context a client can set directly.

### B. Approved chain implementation

Reconcile the approved design with an explicit schema and procedure contract:

- `security_events`: immutable event detail, without competing sequence or
  authoritative hash columns.
- `security_log_chains`: chain identity and current head metadata.
- `security_log_chain_entries`: sole authority for per-chain sequence,
  previous hash, entry hash, record hash, algorithm/canonicalization versions,
  and source linkage.
- SHA-256 over the approved canonical serialization.
- Unique `(chain_id, chain_sequence)` and unique source-record linkage.
- Verify the canonical source record hash before append.
- Acquire a transaction-level advisory lock per chain; read the current head,
  append one entry, and update the chain head in the same transaction.
- Deny ordinary UPDATE/DELETE and direct append access. Only a trusted
  procedure may append.
- Corruption, gaps, hash mismatch, or attempted disabling must fail closed and
  raise an integrity alert. No automatic chain rebuild.
- Preserve independent verification keys/checkpoints, external signed
  checkpoints, and daily integrity verification as part of the wider design.

### C. Lifecycle atomicity

Each start, submit, disconnect-finalization, expiry, and grade operation must
write the lifecycle change, its `security_events` record, the
`security_log_chain_entries` row, and the chain-head update in one
transaction. Force an audit append failure in tests and prove that the attempt
state and chain head remain unchanged.

## 4. Required acceptance tests before any exposure

- A client cannot forge actor context by setting request/session variables.
- Actor context cannot leak between pooled transactions.
- Expired, revoked, suspended, or wrong-school sessions are rejected.
- A student cannot start or submit against another student's enrollment.
- A teacher cannot grade outside their active school/class/year assignment.
- Direct INSERT/UPDATE/DELETE of attempt lifecycle and chain tables is denied
  to runtime roles.
- Duplicate chain source linkage and duplicate chain sequence are rejected.
- Concurrent chain appends produce a gap-free unique sequence.
- Hash verification detects modified source records, previous hashes, and
  entry hashes.
- Failure between event insert, chain insert, head update, and lifecycle update
  rolls back all four.
- Chain gaps/corruption trigger alerting and are never auto-rebuilt.
- Telegram and school-administration roles cannot append or alter the core
  security chain.

## 5. Safety boundary

No Neon catalog query or mutation was performed as part of this source-code
review. No schema, migration, function, trigger, role, grant, revoke, RLS
policy, or deployment has been changed. The PR remains Draft.
