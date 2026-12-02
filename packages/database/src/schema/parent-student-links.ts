import { sql } from "drizzle-orm";
import {
  boolean,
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

export const parentStudentLinks = pgTable(
  "parent_student_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    parentMemberId: uuid("parent_member_id").notNull(),
    studentMemberId: uuid("student_member_id").notNull(),
    relationship: varchar("relationship"),
    canViewResults: boolean("can_view_results").notNull().default(true),
    canViewAttendance: boolean("can_view_attendance").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_parent_student_parent",
      columns: [table.schoolId, table.parentMemberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_parent_student_student",
      columns: [table.schoolId, table.studentMemberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("restrict"),
    check(
      "parent_student_not_same",
      sql`${table.parentMemberId} <> ${table.studentMemberId}`,
    ),
    check(
      "parent_student_relationship_valid",
      sql`${table.relationship} IS NULL OR length(trim(${table.relationship})) > 0`,
    ),
    uniqueIndex("uq_parent_student_link").on(
      table.schoolId,
      table.parentMemberId,
      table.studentMemberId,
    ),
    uniqueIndex("uq_parent_student_links_school_id").on(
      table.schoolId,
      table.id,
    ),
    index("idx_parent_student_parent").on(
      table.schoolId,
      table.parentMemberId,
      table.isActive,
    ),
    index("idx_parent_student_student").on(
      table.schoolId,
      table.studentMemberId,
      table.isActive,
    ),
  ],
);
