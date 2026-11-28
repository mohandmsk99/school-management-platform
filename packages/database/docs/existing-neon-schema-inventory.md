# Existing Neon schema inventory — Phase 54.48

**Inspection date:** 2026-11-28  
**Method:** read-only catalog queries and table descriptions. No DDL/DML, grants, role changes, or RLS changes were executed.

## Branch inventory

| Metric                                      | Development | Production |
| ------------------------------------------- | ----------: | --------: |
| Public tables                               |          27 |        27 |
| Columns                                     |         253 |       257 |
| Constraints                                 |         391 |       390 |
| Indexes                                     |         114 |       111 |
| Trigger events exposed by information_schema |          13 |         0 |
| Routines in public/app_private              |           5 |         0 |
| Tables with RLS enabled                     |           0 |         0 |
| RLS policies                                |           0 |         0 |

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

The existing Development `exam_settings` table separately contains attempt/shuffle/result/review fields. The intended single source of truth for exam configuration must be decided before convergence; blindly adding the five Production columns to Development would duplicate configuration.

### `student_answers`

- Development has 12 columns; Production has 11.
- Development-only `exam_id uuid NOT NULL`.
- `selected_option_id` is NOT NULL in Development and nullable in Production.

The Development composite foreign keys use `exam_id` to bind an answer to both the attempt's exam and the selected exam question. This is a stronger integrity design, but the final answer model must also support non-choice questions (text, essay, matching, ordering, multi-select) from the approved assessment design. Do not simply make the option mandatory.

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

The code currently maps 16 reviewed tables:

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

The remaining 11 tables are not yet represented in Drizzle. This is deliberate: a partial model must not be mistaken for a complete baseline or used to push changes to an existing database.

**Known representation limitation:** the Development `fk_audit_logs_member` constraint uses column-specific `ON DELETE SET NULL (actor_member_id)`. Drizzle's current foreign-key builder does not express the column-list form, so the schema declaration omits the delete action. This must be preserved in any reviewed migration/baseline SQL and verified before migration generation.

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
