import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { gradeLevels } from "./grade-levels.js";

export const subjects = pgTable(
  "subjects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    gradeLevelId: uuid("grade_level_id"),
    name: varchar("name").notNull(),
    code: varchar("code").notNull(),
    description: text("description"),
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
      name: "fk_subjects_grade_level",
      columns: [table.schoolId, table.gradeLevelId],
      foreignColumns: [gradeLevels.schoolId, gradeLevels.id],
    }).onDelete("restrict"),
    check("subjects_code_not_empty", sql`length(trim(${table.code})) > 0`),
    check(
      "subjects_description_not_empty",
      sql`${table.description} IS NULL OR length(trim(${table.description})) > 0`,
    ),
    check("subjects_name_not_empty", sql`length(trim(${table.name})) > 0`),
    uniqueIndex("uq_subjects_school_id").on(table.schoolId, table.id),
    uniqueIndex("uq_subjects_school_code").on(table.schoolId, table.code),
    index("idx_subjects_grade").on(table.schoolId, table.gradeLevelId),
    index("idx_subjects_active").on(table.schoolId, table.isActive),
  ],
);
