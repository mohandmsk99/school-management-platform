import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { schoolMembers } from "./school-members.js";

export const teacherProfiles = pgTable(
  "teacher_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    memberId: uuid("member_id").notNull(),
    employeeCode: varchar("employee_code"),
    specialization: varchar("specialization"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_teacher_profiles_member",
      columns: [table.schoolId, table.memberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("restrict"),
    check(
      "teacher_profiles_employee_code_not_empty",
      sql`${table.employeeCode} IS NULL OR length(trim(${table.employeeCode})) > 0`,
    ),
    check(
      "teacher_profiles_specialization_not_empty",
      sql`${table.specialization} IS NULL OR length(trim(${table.specialization})) > 0`,
    ),
    uniqueIndex("uq_teacher_profiles_employee_code").on(
      table.schoolId,
      table.employeeCode,
    ),
    uniqueIndex("uq_teacher_profiles_member").on(
      table.schoolId,
      table.memberId,
    ),
    index("idx_teacher_profiles_member").on(table.memberId),
  ],
);
