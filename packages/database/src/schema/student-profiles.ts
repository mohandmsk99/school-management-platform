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

export const studentProfiles = pgTable(
  "student_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    memberId: uuid("member_id").notNull(),
    studentCode: varchar("student_code"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_student_profiles_member",
      columns: [table.schoolId, table.memberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("restrict"),
    check(
      "student_profiles_code_not_empty",
      sql`${table.studentCode} IS NULL OR length(trim(${table.studentCode})) > 0`,
    ),
    uniqueIndex("uq_student_profiles_code").on(
      table.schoolId,
      table.studentCode,
    ),
    uniqueIndex("uq_student_profiles_member").on(
      table.schoolId,
      table.memberId,
    ),
    index("idx_student_profiles_member").on(table.memberId),
  ],
);
