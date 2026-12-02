# Project Baseline

## Purpose

A multi-school education platform with isolated school data, controlled user identities and memberships, academic administration, exams and quizzes, notifications, and school-specific Telegram bot integration.

This document records approved product and security requirements. It is not evidence that these features have already been implemented.

## Repository status at baseline

- The default branch inspected for this baseline is `main`.
- At inspection time, the repository contained a short `README.md`.
- No application source tree or recognized package/build manifest was found at the repository root (`package.json`, `pyproject.toml`, `composer.json`, `Cargo.toml`, or `go.mod`).
- A manually triggered GitHub Actions workflow was separately created on branch `workflow/manual-test`; it has not been confirmed as executed successfully.
- No Neon schema, data, role, grant, RLS, or production changes are made by this documentation baseline.

## Product requirements

### Identity and sessions

- An account may use verified email/password or verified Telegram ownership as a login method.
- An account must not become active until at least one login method is verified.
- One account may link both email and Telegram.
- Do not automatically merge accounts based only on matching names.
- A Telegram-only user is not forced to add email/password.
- Reusing an account in another school requires eligibility checks and a distinct school membership.
- Sessions must support expiry, renewal, revocation, and logout. Revoked sessions must never be reactivated.
- Authorization must re-check session, membership, and school status during protected operations.

### School isolation and Telegram

- School data must be isolated; no cross-school access by default.
- Each school uses its own separately bound Telegram bot rather than a shared bot with school selection.
- Bot credentials and tokens must be protected.
- Incoming Telegram updates must be deduplicated.
- Outgoing messages and logs must remain associated with the correct school.
- Bot disconnection, invalid bot binding, school suspension, and school transitions need explicit safe handling.
- Security-relevant actions must be auditable.

### Academic modules and assessments

- Parent portal is optional.
- Teachers may optionally create quizzes linked to lesson content.
- Supported question types: single-correct multiple choice and true/false.
- Attempt limits may be one, limited, or unlimited; scoring policies may use highest, latest, or average score.
- Assessment timing may be per-student duration, untimed, or fixed opening time.
- If a student disconnects, answers received so far are submitted according to the approved behavior.
- A class must not have conflicting fixed-time exams.

## Security principles

1. Deny access by default and enforce tenant/school isolation at the database boundary.
2. Derive school scope from verified identity and active membership, never from untrusted client input alone.
3. Apply least privilege to runtime, worker, detector, and administrative roles.
4. Keep privileged operations narrow, auditable, and protected against privilege escalation.
5. Preserve immutable or tamper-evident security history where specified by the approved design.
6. Treat migrations, grants, RLS changes, secret rotation, and production deployment as controlled operations with validation and rollback planning.
7. Never place credentials, tokens, or private keys in source control.

## Delivery sequence

1. Establish the real application source, framework, runtime, and deployment topology.
2. Inventory the current Neon schema, roles, grants, functions, triggers, and RLS in read-only mode.
3. Reconcile the live implementation against the approved product and security requirements.
4. Implement changes in isolated development branches and non-production environments.
5. Add automated tests for tenant isolation, authorization, sessions, Telegram separation, and academic workflows.
6. Review migration plans and operational impact before applying database changes.
7. Deploy only after tests, security review, backup/restore readiness, and release checks pass.

## Status vocabulary

- **Verified**: directly inspected or tested.
- **Designed**: requirement or approach agreed, but not implemented.
- **Implemented**: code or configuration exists in a named branch/commit.
- **Tested**: automated or documented test has passed.
- **Deployed**: running in the stated environment and verified there.

Do not use these statuses interchangeably.
