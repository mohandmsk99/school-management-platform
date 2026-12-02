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
import { schools } from "./schools.js";
import { users } from "./users.js";

export const schoolMembers = pgTable(
  "school_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    userId: uuid("user_id").notNull(),
    status: varchar("status").notNull().default("active"),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_school_members_school",
      columns: [table.schoolId],
      foreignColumns: [schools.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_school_members_user",
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    check(
      "school_members_status_valid",
      sql`${table.status} IN ('active', 'suspended', 'pending')`,
    ),
    uniqueIndex("uq_school_members_school_user").on(
      table.schoolId,
      table.userId,
    ),
    uniqueIndex("uq_school_members_school_id").on(table.schoolId, table.id),
    index("idx_school_members_user").on(table.userId),
    index("idx_school_members_school_status").on(table.schoolId, table.status),
  ],
);
