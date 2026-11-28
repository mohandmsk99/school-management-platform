import { describe, expect, it } from "vitest";
import { getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { schema } from "./index.js";

describe("database schema baseline", () => {
  it("maps only reviewed existing Development tables", () => {
    expect(
      Object.values(schema)
        .map((table) => getTableName(table))
        .sort(),
    ).toEqual([
      "academic_years",
      "attendance_records",
      "audit_logs",
      "classrooms",
      "grade_levels",
      "parent_student_links",
      "school_member_roles",
      "school_members",
      "schools",
      "student_enrollments",
      "student_profiles",
      "subjects",
      "teacher_assignments",
      "teacher_profiles",
      "telegram_accounts",
      "users",
    ]);
  });

  it("keeps tenant membership and role tables distinct", () => {
    expect(getTableName(schema.schoolMembers)).toBe("school_members");
    expect(getTableName(schema.schoolMemberRoles)).toBe("school_member_roles");
  });

  it("scopes a role membership foreign key by both school and member", () => {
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
    expect(
      foreignKeys.every((fk) => fk.reference().columns.length === 2),
    ).toBe(true);
  });

  it("keeps teacher assignment classroom scoped to its school and year", () => {
    const table = getTableConfig(schema.teacherAssignments);
    const fk = table.foreignKeys.find(
      (item) => item.getName() === "fk_teacher_assignments_classroom",
    );
    expect(fk?.reference().columns).toHaveLength(3);
    expect(fk?.reference().foreignColumns).toHaveLength(3);
  });

  it(
    "keeps student enrollments scoped to the same school and academic year as their classroom",
    () => {
      const enrollmentTable = getTableConfig(schema.studentEnrollments);
      const classroomForeignKey = enrollmentTable.foreignKeys.find(
        (foreignKey) => foreignKey.getName() === "fk_enrollments_classroom",
      );
      const reference = classroomForeignKey?.reference();

      expect(reference?.columns).toHaveLength(3);
      expect(reference?.foreignColumns).toHaveLength(3);
    },
  );
});
