import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  uniqueIndex,
  uuid,
  varchar,
  timestamp,
} from "drizzle-orm/pg-core";
import { schoolMembers } from "./school-members.js";

export const schoolMemberRoles = pgTable(
  "school_member_roles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    memberId: uuid("member_id").notNull(),
    role: varchar("role").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_member_roles_membership",
      columns: [table.schoolId, table.memberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("cascade"),
    check(
      "school_member_roles_valid",
      sql`${table.role} IN ('school_admin', 'teacher', 'student')`,
    ),
    uniqueIndex("uq_school_member_role").on(
      table.schoolId,
      table.memberId,
      table.role,
    ),
    index("idx_school_member_roles_lookup").on(
      table.schoolId,
      table.role,
      table.memberId,
    ),
  ],
);
