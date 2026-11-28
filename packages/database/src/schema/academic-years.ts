import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { schools } from "./schools.js";

export const academicYears = pgTable(
  "academic_years",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    name: varchar("name").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    status: varchar("status").notNull().default("planned"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_academic_years_school",
      columns: [table.schoolId],
      foreignColumns: [schools.id],
    }).onDelete("restrict"),
    check(
      "academic_years_dates_valid",
      sql`${table.endDate} > ${table.startDate}`,
    ),
    check(
      "academic_years_name_not_empty",
      sql`length(trim(${table.name})) > 0`,
    ),
    check(
      "academic_years_status_valid",
      sql`${table.status} IN ('planned', 'active', 'completed', 'archived')`,
    ),
    uniqueIndex("uq_academic_years_school_name").on(table.schoolId, table.name),
    uniqueIndex("uq_academic_years_school_id").on(table.schoolId, table.id),
    uniqueIndex("uq_academic_years_one_active")
      .on(table.schoolId)
      .where(sql`${table.status} = 'active'`),
    index("idx_academic_years_school_status").on(table.schoolId, table.status),
  ],
);
