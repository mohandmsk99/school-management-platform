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
import { academicYears } from "./academic-years.js";
import { gradeLevels } from "./grade-levels.js";

export const classrooms = pgTable(
  "classrooms",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    gradeLevelId: uuid("grade_level_id").notNull(),
    name: varchar("name").notNull(),
    code: varchar("code").notNull(),
    capacity: integer("capacity"),
    status: varchar("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_classrooms_academic_year",
      columns: [table.schoolId, table.academicYearId],
      foreignColumns: [academicYears.schoolId, academicYears.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_classrooms_grade_level",
      columns: [table.schoolId, table.gradeLevelId],
      foreignColumns: [gradeLevels.schoolId, gradeLevels.id],
    }).onDelete("restrict"),
    check(
      "classrooms_capacity_valid",
      sql`${table.capacity} IS NULL OR ${table.capacity} > 0`,
    ),
    check("classrooms_code_not_empty", sql`length(trim(${table.code})) > 0`),
    check("classrooms_name_not_empty", sql`length(trim(${table.name})) > 0`),
    check(
      "classrooms_status_valid",
      sql`${table.status} IN ('active', 'inactive', 'archived')`,
    ),
    uniqueIndex("uq_classrooms_school_id").on(table.schoolId, table.id),
    uniqueIndex("uq_classrooms_year_code").on(
      table.schoolId,
      table.academicYearId,
      table.code,
    ),
    uniqueIndex("uq_classrooms_school_year_id").on(
      table.schoolId,
      table.academicYearId,
      table.id,
    ),
    index("idx_classrooms_grade").on(table.schoolId, table.gradeLevelId),
    index("idx_classrooms_year_status").on(
      table.schoolId,
      table.academicYearId,
      table.status,
    ),
  ],
);
