import { describe, expect, it } from "vitest";
import { getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { schema } from "./index.js";

describe("database schema baseline", () => {
  it("maps reviewed tables and versioned exam tables", () => {
    expect(
      Object.values(schema)
        .map((table) => getTableName(table))
        .sort(),
    ).toEqual([
      "academic_years",
      "attendance_records",
      "audit_logs",
      "classrooms",
      "exam_attempt_question_options",
      "exam_attempt_questions",
      "exam_attempts",
      "exam_question_version_options",
      "exam_question_versions",
      "exam_questions",
      "exam_schedule_slots",
      "exam_settings",
      "exams",
      "file_attachments",
      "grade_levels",
      "notifications",
      "parent_student_links",
      "question_options",
      "school_member_roles",
      "school_members",
      "schools",
      "student_answers",
      "student_enrollments",
      "student_profiles",
      "subjects",
      "teacher_assignments",
      "teacher_profiles",
      "telegram_accounts",
      "telegram_message_logs",
      "telegram_update_logs",
      "user_sessions",
      "users",
    ]);
  });

  it("keeps tenant membership and role tables distinct", () => {
    expect(getTableName(schema.schoolMembers)).toBe("school_members");
    expect(getTableName(schema.schoolMemberRoles)).toBe("school_member_roles");
  });

  it("scopes role membership foreign keys by both school and member", () => {
    const roleTable = getTableConfig(schema.schoolMemberRoles);
    const membershipForeignKey = roleTable.foreignKeys[0];
    const reference = membershipForeignKey?.reference();

    expect(reference?.columns).toHaveLength(2);
    expect(reference?.foreignColumns).toHaveLength(2);
  });

  it("keeps attendance records tied to school, year, and enrollment", () => {
    const table = getTableConfig(schema.attendanceRecords);
    const fk = table.foreignKeys.find(
      (item) => item.getName() === "fk_attendance_enrollment",
    );
    expect(fk?.reference().columns).toHaveLength(3);
    expect(fk?.reference().foreignColumns).toHaveLength(3);
  });

  it("keeps parent and student memberships scoped to the same school", () => {
    const table = getTableConfig(schema.parentStudentLinks);
    const foreignKeys = table.foreignKeys;
    expect(foreignKeys).toHaveLength(2);
    expect(foreignKeys.every((fk) => fk.reference().columns.length === 2)).toBe(
      true,
    );
  });

  it("keeps teacher assignment classroom scoped to its school and year", () => {
    const table = getTableConfig(schema.teacherAssignments);
    const fk = table.foreignKeys.find(
      (item) => item.getName() === "fk_teacher_assignments_classroom",
    );
    expect(fk?.reference().columns).toHaveLength(3);
    expect(fk?.reference().foreignColumns).toHaveLength(3);
  });

  it("scopes enrollments to their school and academic year", () => {
    const enrollmentTable = getTableConfig(schema.studentEnrollments);
    const classroomForeignKey = enrollmentTable.foreignKeys.find(
      (foreignKey) => foreignKey.getName() === "fk_enrollments_classroom",
    );
    const reference = classroomForeignKey?.reference();

    expect(reference?.columns).toHaveLength(3);
    expect(reference?.foreignColumns).toHaveLength(3);
  });

  it("binds attempts to the exact enrollment identity", () => {
    const attemptTable = getTableConfig(schema.examAttempts);
    const enrollmentForeignKey = attemptTable.foreignKeys.find(
      (item) => item.getName() === "fk_exam_attempts_enrollment_identity",
    );
    const reference = enrollmentForeignKey?.reference();

    expect(reference?.columns).toHaveLength(5);
    expect(reference?.foreignColumns).toHaveLength(5);
    expect(
      getTableConfig(schema.studentEnrollments).indexes.some(
        (item) =>
          item.config.name === "uq_student_enrollments_exam_identity" &&
          item.config.unique,
      ),
    ).toBe(true);
  });

  it("binds attempt questions to exact immutable question versions", () => {
    const table = getTableConfig(schema.examAttemptQuestions);
    const versionForeignKey = table.foreignKeys.find(
      (item) => item.getName() === "fk_exam_attempt_questions_version",
    );
    const reference = versionForeignKey?.reference();

    expect(reference?.columns).toHaveLength(4);
    expect(reference?.foreignColumns).toHaveLength(4);
  });

  it("snapshots version options per attempt", () => {
    const table = getTableConfig(schema.examAttemptQuestionOptions);
    const questionForeignKey = table.foreignKeys.find(
      (item) => item.getName() === "fk_exam_attempt_question_options_question",
    );
    const versionOptionForeignKey = table.foreignKeys.find(
      (item) =>
        item.getName() === "fk_exam_attempt_question_options_version_option",
    );

    expect(questionForeignKey?.reference().columns).toHaveLength(6);
    expect(questionForeignKey?.reference().foreignColumns).toHaveLength(6);
    expect(versionOptionForeignKey?.reference().columns).toHaveLength(4);
    expect(versionOptionForeignKey?.reference().foreignColumns).toHaveLength(4);
  });

  it("binds answers to options presented in the attempt", () => {
    const table = getTableConfig(schema.studentAnswers);
    const presentedOptionForeignKey = table.foreignKeys.find(
      (item) => item.getName() === "fk_student_answers_presented_option",
    );

    expect(presentedOptionForeignKey?.reference().columns).toHaveLength(7);
    expect(presentedOptionForeignKey?.reference().foreignColumns).toHaveLength(
      7,
    );
  });

  it("ties schedule slots to the assignment and classroom", () => {
    const table = getTableConfig(schema.examScheduleSlots);
    const examAssignmentForeignKey = table.foreignKeys.find(
      (item) => item.getName() === "fk_exam_schedule_slots_exam_assignment",
    );
    const classroomAssignmentForeignKey = table.foreignKeys.find(
      (item) =>
        item.getName() === "fk_exam_schedule_slots_classroom_assignment",
    );

    expect(examAssignmentForeignKey?.reference().columns).toHaveLength(3);
    expect(examAssignmentForeignKey?.reference().foreignColumns).toHaveLength(
      3,
    );
    expect(classroomAssignmentForeignKey?.reference().columns).toHaveLength(4);
    expect(
      classroomAssignmentForeignKey?.reference().foreignColumns,
    ).toHaveLength(4);
    expect(table.checks.map((item) => item.name)).toContain(
      "exam_schedule_slots_interval_valid",
    );
  });

  it("models timed and untimed exams as mutually exclusive states", () => {
    const table = getTableConfig(schema.exams);
    const columns = new Map(
      table.columns.map((column) => [column.name, column]),
    );

    expect(columns.get("duration_minutes")?.notNull).toBe(false);
    expect(table.checks.map((item) => item.name)).toContain(
      "exams_duration_valid",
    );
    expect(table.checks.map((item) => item.name)).toContain(
      "exams_duration_mode_valid",
    );
  });

  it("models attempt limits and approved scoring policies", () => {
    const table = getTableConfig(schema.examSettings);
    const columns = new Map(
      table.columns.map((column) => [column.name, column]),
    );

    expect(columns.get("max_attempts")?.notNull).toBe(false);
    expect(table.checks.map((item) => item.name)).toContain(
      "exam_settings_attempt_limit_valid",
    );
    expect(table.checks.map((item) => item.name)).toContain(
      "exam_settings_scoring_policy_valid",
    );
  });

  it("snapshots total marks and keeps grading state consistent", () => {
    const table = getTableConfig(schema.examAttempts);
    const columns = new Map(
      table.columns.map((column) => [column.name, column]),
    );

    expect(columns.get("total_marks_snapshot")?.notNull).toBe(true);
    expect(table.checks.map((item) => item.name)).toContain(
      "exam_attempts_total_marks_snapshot_valid",
    );
    expect(table.checks.map((item) => item.name)).toContain(
      "exam_attempts_graded_marks_consistent",
    );
  });

  it("snapshots timed duration and deadline on each attempt", () => {
    const table = getTableConfig(schema.examAttempts);
    const columns = new Map(
      table.columns.map((column) => [column.name, column]),
    );
    expect(columns.get("duration_minutes_snapshot")).toBeDefined();
    expect(columns.get("expires_at")).toBeDefined();
    expect(table.checks.map((item) => item.name)).toContain(
      "exam_attempts_duration_snapshot_valid",
    );
  });

  it("allows only the approved exam attempt states", () => {
    const table = getTableConfig(schema.examAttempts);
    const statusCheck = table.checks.find(
      (item) => item.name === "exam_attempts_status_valid",
    );

    expect(statusCheck).toBeDefined();
  });

  it("models global and school session scope explicitly", () => {
    const table = getTableConfig(schema.userSessions);
    const columns = new Map(
      table.columns.map((column) => [column.name, column]),
    );

    expect(columns.get("school_id")?.notNull).toBe(false);
    expect(columns.get("session_scope")?.notNull).toBe(true);
    expect(columns.get("token_hash")?.notNull).toBe(true);
    expect(columns.get("revoked_at")).toBeDefined();
    expect(table.checks.map((item) => item.name)).toContain(
      "user_sessions_scope_school_consistent",
    );
  });

  it("preserves session history when membership is deleted", () => {
    const table = getTableConfig(schema.userSessions);
    const membershipForeignKey = table.foreignKeys.find(
      (item) => item.getName() === "fk_user_sessions_school_member",
    );
    const reference = membershipForeignKey?.reference();

    expect(reference?.columns).toHaveLength(2);
    expect(reference?.foreignColumns).toHaveLength(2);
    expect(membershipForeignKey?.onDelete).toBe("restrict");
  });

  it("requires unique token hashes and consistent revocation state", () => {
    const table = getTableConfig(schema.userSessions);

    expect(
      table.indexes.some(
        (item) =>
          item.config.name === "uq_user_sessions_token_hash" &&
          item.config.unique,
      ),
    ).toBe(true);
    expect(table.checks.map((item) => item.name)).toContain(
      "user_sessions_revocation_consistent",
    );
    expect(table.checks.map((item) => item.name)).toContain(
      "user_sessions_status_valid",
    );
  });
});
