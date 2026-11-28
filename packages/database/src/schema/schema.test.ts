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
      "classrooms",
      "grade_levels",
      "school_member_roles",
      "school_members",
      "schools",
      "student_enrollments",
      "subjects",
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

  it("keeps student enrollments scoped to the same school and academic year as their classroom", () => {
    const enrollmentTable = getTableConfig(schema.studentEnrollments);
    const classroomForeignKey = enrollmentTable.foreignKeys.find(
      (foreignKey) => foreignKey.getName() === "fk_enrollments_classroom",
    );
    const reference = classroomForeignKey?.reference();

    expect(reference?.columns).toHaveLength(3);
    expect(reference?.foreignColumns).toHaveLength(3);
  });
});
