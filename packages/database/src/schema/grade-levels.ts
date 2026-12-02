import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { schools } from "./schools.js";

export const gradeLevels = pgTable(
  "grade_levels",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    parentId: uuid("parent_id"),
    name: varchar("name").notNull(),
    code: varchar("code").notNull(),
    levelOrder: integer("level_order").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_grade_levels_school",
      columns: [table.schoolId],
      foreignColumns: [schools.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_grade_levels_parent",
      columns: [table.schoolId, table.parentId],
      foreignColumns: [table.schoolId, table.id],
    }).onDelete("restrict"),
    check("grade_levels_code_not_empty", sql`length(trim(${table.code})) > 0`),
    check("grade_levels_name_not_empty", sql`length(trim(${table.name})) > 0`),
    check(
      "grade_levels_not_own_parent",
      sql`${table.parentId} IS NULL OR ${table.parentId} <> ${table.id}`,
    ),
    check("grade_levels_order_positive", sql`${table.levelOrder} > 0`),
    uniqueIndex("uq_grade_levels_school_code").on(table.schoolId, table.code),
    uniqueIndex("uq_grade_levels_school_id").on(table.schoolId, table.id),
    index("idx_grade_levels_parent").on(table.schoolId, table.parentId),
  ],
);
