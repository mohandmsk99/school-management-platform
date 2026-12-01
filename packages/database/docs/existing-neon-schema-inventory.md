# Existing Neon schema inventory — Phase 54.48

**Inspection date:** 2026-11-28

**Method:** read-only catalog queries and table descriptions. No DDL/DML, grants, role changes, or RLS changes were executed.

## Branch inventory

| Metric                                       | Development | Production |
| -------------------------------------------- | ----------: | ---------: |
| Public tables                                |          27 |         27 |
| Columns                                      |         253 |        257 |
| Constraints                                  |         391 |        390 |
| Indexes                                      |         114 |        111 |
| Trigger events exposed by information_schema |          13 |          0 |
| Routines in public/app_private               |           5 |          0 |
| Tables with RLS enabled                      |           0 |          0 |
| RLS policies                                 |           0 |          0 |

The Development branch has additional integrity routines and trigger events. The branches are **not schema-equivalent**. Development is a review candidate, not an automatically authoritative schema to copy wholesale.

## Existing tables

1. `academic_years`
2. `attendance_records`
3. `audit_logs`
4. `classrooms`
5. `exam_attempts`
6. `exam_questions`
7. `exam_settings`
8. `exams`
9. `file_attachments`
10. `grade_levels`
11. `notifications`
12. `parent_student_links`
13. `question_options`
14. `school_member_roles`
15. `school_members`
16. `schools`
17. `student_answers`
18. `student_enrollments`
19. `student_profiles`
20. `subjects`
21. `teacher_assignments`
22. `teacher_profiles`
23. `telegram_accounts`
24. `telegram_message_logs`
25. `telegram_update_logs`
26. `user_sessions`
27. `users`

## Confirmed column drift

### `exams`

Development has 15 columns. Production has 20. Production-only columns:

- `max_attempts smallint NOT NULL DEFAULT 1`
- `shuffle_questions boolean NOT NULL DEFAULT false`
- `shuffle_options boolean NOT NULL DEFAULT false`
- `show_result_immediately boolean NOT NULL DEFAULT true`
- `allow_review boolean NOT NULL DEFAULT true`

The existing Development `exam_settings` table separately contains attempt/shuffle/result/review fields. Its `max_attempts` check permits 1–20 and `show_result_immediately` defaults to false; Production `exams.max_attempts` has a matching 1–20 check, but Production `exam_settings.max_attempts` only checks greater than zero. The intended single source of truth for exam configuration must be decided before convergence; blindly adding the five Production columns to Development would duplicate configuration.

### `student_answers`

- Development has 12 columns; Production has 11.
- Development-only `exam_id uuid NOT NULL`.
- `selected_option_id` is NOT NULL in Development and nullable in Production.

Development uses composite foreign keys with `exam_id` to bind an answer to the attempt's exam, the question, and an option belonging to that question. Its content check currently requires an option and disallows text, while Production permits a null option and requires at least an option or text. This is a schema/design conflict that must be assessed against the approved assessment scope: single-correct multiple-choice questions and true/false questions only. No essay, free-text, matching, ordering, or multiple-correct-choice question types are approved. The target must represent both approved types while retaining strict school/exam/attempt/question/option consistency; neither branch should be copied blindly.

### `user_sessions`

- `school_id` is NOT NULL in Development and nullable in Production.
- The approved identity design allows global sessions without a school context, so nullable school context is the target direction. Existing composite membership constraints and session authorization need redesign/review together; changing nullability alone is not sufficient.

## Development-only integrity routines and trigger events

Routines observed in Development:

- `require_school_member_role`
- `enforce_school_member_role_integrity`
- `create_default_exam_settings`
- `prevent_direct_exam_settings_delete`
- `app_private.has_another_active_school_admin`

Trigger events observed:

- `trg_enforce_school_member_role_integrity`: INSERT, UPDATE, DELETE on `school_member_roles`
- `trg_require_student_role_enrollment`: INSERT, UPDATE on `student_enrollments`
- `trg_require_student_role_profile`: INSERT, UPDATE on `student_profiles`
- `trg_require_teacher_role_assignment`: INSERT, UPDATE on `teacher_assignments`
- `trg_require_teacher_role_profile`: INSERT, UPDATE on `teacher_profiles`
- `trg_create_default_exam_settings`: INSERT on `exams`
- `trg_prevent_direct_exam_settings_delete`: DELETE on `exam_settings`

Production has no corresponding trigger events or routines. The SECURITY DEFINER function `app_private.has_another_active_school_admin` is security-sensitive and must be reviewed for owner, EXECUTE grants, search_path, row locking, and caller privileges before any migration.

## Current Drizzle mapping

The code currently maps all 27 Development tables as Drizzle declarations:

- `users`
- `schools`
- `school_members`
- `school_member_roles`
- `telegram_accounts`
- `academic_years`
- `grade_levels`
- `classrooms`
- `subjects`
- `student_enrollments`
- `attendance_records`
- `audit_logs`
- `student_profiles`
- `teacher_profiles`
- `teacher_assignments`
- `parent_student_links`

The Drizzle schema package contains declarations for all 27 Development public tables as inspected. The declarations represent Development as inspected, not a converged cross-branch baseline. Production drift remains documented above and must be reconciled before migration generation.

**Known representation limitations:** Development's `fk_audit_logs_member` uses column-specific `ON DELETE SET NULL (actor_member_id)`, which the current Drizzle foreign-key builder cannot represent; the schema declaration omits that action and any migration must preserve it. Development `student_answers` requires `selected_option_id` and has an option-only content check. That shape may support the approved single-correct MCQ and true/false scope only if true/false is represented through exactly two controlled options and the correctness rules are enforced; this must be verified in the target model and tests. Do not add essay, free-text, matching, ordering, or multiple-correct-choice formats without a new product approval. The session mapping likewise reflects Development's non-null `school_id`; Production allows null and the global-session design needs a reviewed target model.

## Focused reconciliation audit (2026-11-28)

Read-only table descriptions were rechecked for `exams`, `exam_settings`, `student_answers`, and `user_sessions` on both Development and Production. The current Drizzle declarations were compared against the Development descriptions.

### Findings and target-model blockers

- **Exam configuration duplication:** Drizzle currently maps the Development `exams` table without Production's five extra configuration columns and separately maps `exam_settings`. Keep configuration in the dedicated settings model as the proposed target pending product review; do not duplicate these fields in `exams`. Preserve school-scoped uniqueness/FK for settings. Reconcile default behavior for `show_result_immediately` (Dev settings false, Production exam column true) explicitly.
- **Approved answer formats:** The approved scope is limited to (1) single-correct multiple choice, with exactly one correct option, and (2) true/false. Essay, free text, matching, ordering, and multiple-correct-choice formats are not approved. Drizzle matches Development's option-only answer structure, including required `selected_option_id`, `exam_id`, composite attempt/exam/question/option integrity, and the option-only check. Confirm that true/false is represented as exactly two controlled options and that exactly one is correct; preserve the composite integrity constraints. No schema change is proposed here.
- **Session scope and tenant integrity:** Development requires `school_id` and enforces composite `(school_id,user_id)` membership. Production permits null school scope but lacks the composite membership FK. For global sessions, the target should allow null scope and enforce school membership only for school-scoped sessions, with explicit authorization rules and a conditional/composite integrity strategy. Simply making the column nullable or copying Production's FK gap would be unsafe.
- **Drizzle fidelity:** The four focused table mappings were compared. `exams` and `exam_settings` match Development's observed columns/defaults/checks/indexes; `student_answers` and `user_sessions` also represent Development, with their target-model limitations documented above. Production is not the mapping target and remains divergent.

### CI status correction

The previously pending CI status is now confirmed green: workflow run **46138961198**, commit `b424cde74f88c1517e3f71e73d911e8817ebe598`. Typecheck, lint, tests, build, and formatting all passed. This does not resolve the database convergence blockers or authorize any Neon writes.

## Trigger/function and privilege review (Development; read-only)

Catalog inspection confirmed the five Development functions and 13 trigger events. Production has none. Key observations:

- `app_private.has_another_active_school_admin(uuid,uuid)` is `SECURITY DEFINER`, owned by the non-login `school_admin_executor`, with explicit `search_path=pg_catalog, app_private, public`. Its body locks the school row before checking active admins. EXECUTE is explicitly limited to `school_admin_executor` and `neondb_owner` in the observed ACL; checks confirmed no execute privilege for `neon_service` or `token_roles`. `neondb_owner` has admin-option membership in the executor role, so role-membership/grant pathways require review as part of the privilege baseline.
- `enforce_school_member_role_integrity` and `require_school_member_role` are invoker-security trigger functions. They serialize role/membership changes with row locks and prevent removing the last active admin and incompatible student/teacher roles. The role-required trigger function has no explicit `search_path` configuration and uses some unqualified relation references; review hardening to schema-qualify references and set a trusted path before any future migration.
- `create_default_exam_settings` inserts default settings on exam creation, including `show_result_immediately=false`, reinforcing the need to reconcile Production's exam-level setting defaults before choosing a canonical model.
- `prevent_direct_exam_settings_delete` blocks direct deletion while the parent exam exists, intended to keep settings lifecycle tied to the exam.
- The helper's lock/last-admin logic and the trigger functions' behavior must be tested for concurrency, cascade semantics, and the executor marker's privilege boundaries. This catalog review is not a code/security certification.

No changes were made to Neon. These are review notes and migration blockers, not authorization to alter roles, functions, triggers, or policies.

## Relationship integrity / constraint and index audit (2026-11-28)

Read-only comparison of Development and Production catalog constraints and indexes across exam attempts/questions/options/answers, parent-student links, enrollments, teacher assignments, file attachments, notifications, and Telegram message/update logs:

- **Exam attempt, question, and option composite keys:** Development has three additional composite UNIQUE constraints that Production lacks: `exam_attempts(school_id,id,exam_id)`, `exam_questions(school_id,exam_id,id)`, and `question_options(school_id,question_id,id)`. They are structural prerequisites for the tighter answer integrity links. These are Production schema gaps; do not copy changes without a migration plan and data validation.
- **Student answer relationships:** Development has stronger composite foreign keys linking answer -> attempt including exam_id, answer -> question within school/exam, and answer -> selected option within school/question. Production's corresponding foreign keys are less specific. Development also requires exam_id and selected_option_id and restricts content to an option; Production permits text answers and nullable option IDs. This is an intentional convergence blocker to redesign, not a recommendation to loosen integrity.
- **Other reviewed domains:** Parent/student links, student enrollments, teacher assignments, file attachments, notifications, and Telegram message/update logs showed no constraint or index-definition drift in this focused comparison.
- **Indexes:** For the reviewed tables, the focused index-definition comparison showed no additional drift beyond the composite unique indexes associated with the three Development-only constraints above. These indexes underpin composite integrity and tenant scoping, not just performance.

The audit is catalog-level and read-only; it does not prove data cleanliness, runtime behavior, or the effectiveness of authorization. Before any migration, validate existing rows, plan constraint ordering, test tenant-crossing negative cases, and reconcile the answer-format model. No Neon writes were performed.

## Additional relationship and constraint drift (2026-11-28)

Read-only Development/Production comparison of constraints and indexes for academic years, attendance, audit logs, classrooms, exam settings, grade levels, school memberships, schools, student/teacher profiles, subjects, Telegram accounts, sessions, and users:

- **Student and teacher profile deletion:** Development uses composite membership foreign keys with `ON DELETE RESTRICT`; Production uses `ON DELETE CASCADE`. Retain the restrictive behavior as the safer review baseline until profile retention and membership offboarding rules are explicitly settled. Do not let membership deletion silently erase educational identity/profile records.
- **Exam attempt limit:** Development constrains `exam_settings.max_attempts` to 1..20; Production only requires a positive value. Confirm the product rule and enforce the same bounded range in the canonical settings model.
- **Session membership integrity:** Development requires `school_id` and enforces `(school_id,user_id)` -> `school_members(school_id,user_id)` with cascade semantics. Production has neither this composite membership FK nor NOT NULL on `school_id`. This is a tenant-integrity divergence; the final model must intentionally support both global and school-scoped sessions, while requiring valid membership for school-scoped sessions.
- **Audit actor membership nulling:** Development's composite actor-membership FK uses column-list `ON DELETE SET NULL (actor_member_id)`, preserving `school_id`; Production uses ordinary `ON DELETE SET NULL`, whose semantics can null both referencing columns. Preserve school attribution when an actor membership is removed, subject to PostgreSQL-version compatibility and Drizzle migration fidelity.
- **Other reviewed constraints/indexes:** The catalog comparison found no other definition drift in this focused set. Existing unique and lookup indexes remain present; this does not establish that every index is optimally used or non-redundant.

These findings are catalog-level only. Validate existing data, deletion workflows, session authentication/authorization paths, and PostgreSQL feature compatibility before designing migrations. No Neon writes were performed.

## Full 27-table column comparison (2026-11-28)

A read-only comparison of every `public` column across all 27 tables was completed using `information_schema.columns` on both branches (Development: 253 columns; Production: 257 columns). The comparison covered column presence, data type/underlying type, nullability, defaults, character lengths, numeric precision, and numeric scale.

- **Development-only:** `student_answers.exam_id uuid NOT NULL`.
- **Production-only:** `exams.max_attempts smallint NOT NULL DEFAULT 1`, `exams.shuffle_questions boolean NOT NULL DEFAULT false`, `exams.shuffle_options boolean NOT NULL DEFAULT false`, `exams.show_result_immediately boolean NOT NULL DEFAULT true`, and `exams.allow_review boolean NOT NULL DEFAULT true`.
- **Nullability differences:** `student_answers.selected_option_id` is NOT NULL in Development and nullable in Production; `user_sessions.school_id` is NOT NULL in Development and nullable in Production.
- **Other compared column attributes:** no additional data-type, default, character-length, numeric-precision, or numeric-scale differences were returned.

## Approved assessment scope

The only approved question types are:

- **Single-correct multiple choice:** exactly one correct answer option per question.
- **True/false:** two controlled answer options, with exactly one correct answer.

Essay, free-text, matching, ordering, and multiple-correct-choice questions are not approved and must not be described or implemented as supported features without a separate product approval. Mathematical, physics, and chemistry symbols and formulas must be supported in question content for elementary, middle, and secondary levels. Interactive diagrams are not part of the approved scope.

This completes the all-table column-level comparison, but not the full schema audit: constraints/index definitions, ownership/grants, role attributes, extensions, RLS bypass behavior, and remaining function/trigger security review still require completion. These findings corroborate the focused exam/answer/session notes above; they do not select a canonical schema or authorize migration.

## Latest CI verification

After the preceding documentation commit, GitHub Actions run **46140254143** on commit `b904dfcaee3c4fd495e439abe958ef3a1adfd74f` completed successfully. Install dependencies, typecheck, lint, tests, build, and formatting all passed. This verifies repository checks only; it does not validate Neon runtime behavior or resolve schema/security blockers.

## Next reconciliation work

1. Complete column, default, nullability, primary/foreign/unique/check constraint and index mappings for all 27 tables on both branches.
2. Compare actual index definitions, not only counts, and detect duplicate/overlapping indexes.
3. Review all trigger functions and SECURITY DEFINER routines, including function bodies and grants.
4. Decide the canonical exam configuration model and non-choice answer structure.
5. Redesign global/school-scoped sessions without weakening tenant isolation.
6. Compare table/column ownership, grants, role attributes, extensions and RLS bypass behavior.
7. Define a reviewed baseline and migration strategy only after all differences are resolved.

## Safety gate

Do not run `drizzle-kit push`, `drizzle-kit migrate`, or execute generated SQL against either shared Neon branch in this phase. No baseline migration is safe until the full schema is mapped and reconciled. Test future migrations on a disposable branch first and obtain separate explicit execution approval before any shared Development or Production write.

## Role attributes, memberships, grants, and RLS bypass audit (2026-11-28)

Read-only catalog comparison of application-relevant roles, role memberships, schema privileges, table grants, and custom routines on Development and Production:

### Role attributes

- Both branches contain the Neon-managed roles `cloud_admin`, `neon_service`, `neon_superuser`, `neondb_owner`, and `token_roles`.
- The Neon-managed elevated roles retain `BYPASSRLS` on both branches: `cloud_admin` (also superuser), `neon_service`, `neon_superuser`, and `neondb_owner`. This is provider/platform administration capability, not a suitable application end-user role.
- `token_roles` has `BYPASSRLS=false`, cannot log in, and has no direct table grants in the inspected public schema.
- Development alone contains `school_admin_executor`: NOLOGIN, NOINHERIT, no superuser/role-creation/database-creation/replication/BYPASSRLS privileges. Production does not contain this role.

### Role membership and executor boundary

- Development grants `school_admin_executor` membership to `neondb_owner` with `ADMIN OPTION`, but `INHERIT=false` and `SET=false` for that membership. The owner therefore cannot inherit or assume the executor role through this membership as currently configured, although the admin option is a separate membership-delegation capability and must be considered in the privilege review.
- Both branches show `neon_service` and `neondb_owner` as members of `neon_superuser`; these are Neon-managed memberships.
- Production has no executor membership because the executor role and its helper function are absent.

### Table and schema grants

- Development grants `school_admin_executor` SELECT only on exactly seven public tables: `school_member_roles`, `school_members`, `schools`, `student_enrollments`, `student_profiles`, `teacher_assignments`, and `teacher_profiles`. No INSERT, UPDATE, DELETE, TRUNCATE, or grantable table privileges were observed for this role.
- Production has no corresponding non-owner public table grants in the inspected role-table-grants view.
- Development has an `app_private` schema; Production does not. In Development, `school_admin_executor` has USAGE and CREATE on `app_private`, while `neon_service` and `neondb_owner` have USAGE but not CREATE; `token_roles` has neither. In `public`, the inspected application roles have USAGE; CREATE is limited to `neondb_owner`.
- The `app_private.has_another_active_school_admin(uuid,uuid)` SECURITY DEFINER function exists only in Development, is owned by `school_admin_executor`, has a pinned `search_path=pg_catalog, app_private, public`, and its explicit EXECUTE ACL lists only `neondb_owner` and `school_admin_executor`. The other four Development routines are invoker-security trigger functions and their catalog ACLs include PUBLIC EXECUTE; they are trigger functions, not ordinary callable application APIs. Production has no custom routines in the inspected schemas.

### Security interpretation and blockers

- The absence of RLS on all 27 public tables remains a critical tenant-isolation gap. The presence of provider roles with BYPASSRLS makes a future RLS design dependent on a deliberately restricted application connection role and verified connection identity; enabling policies alone will not protect requests that connect as a bypass role or table owner.
- No dedicated `app_runtime` role was found in either branch. Do not assume the current Neon owner/service connection is an appropriately restricted application runtime identity.
- The Development-only executor role, schema, function, grants, and membership delegation must be reconciled with Production before any baseline or migration. Preserve least privilege; review whether ADMIN OPTION is needed and remove it only through a separately approved change.
- The catalog review does not prove effective privileges for every possible SET ROLE path, provider-internal behavior, or runtime connection. Validate effective permissions using the actual intended application connection identity and negative tests before certification.

No roles, memberships, grants, schemas, functions, or RLS settings were changed. This section records catalog observations and security blockers only; it is not authorization to apply privilege or policy changes.
