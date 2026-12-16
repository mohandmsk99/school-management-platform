import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  integer,
  varchar,
  text,
  numeric,
} from "drizzle-orm/pg-core";
import { teacherAssignments } from "./teacher-assignments.js";
import { schoolMembers } from "./school-members.js";

export const exams = pgTable(
  "exams",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    teacherAssignmentId: uuid("teacher_assignment_id").notNull(),
    createdByMemberId: uuid("created_by_member_id").notNull(),
    title: varchar("title").notNull(),
    description: text("description"),
    instructions: text("instructions"),
    status: varchar("status").notNull().default("draft"),
    durationMode: varchar("duration_mode").notNull().default("timed"),
    durationMinutes: integer("duration_minutes"),
    totalMarks: numeric("total_marks").notNull(),
    passingMarks: numeric("passing_marks").notNull().default("0"),
    availableFrom: timestamp("available_from", { withTimezone: true }),
    availableUntil: timestamp("available_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_exams_creator",
      columns: [table.schoolId, table.createdByMemberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_exams_teacher_assignment",
      columns: [table.schoolId, table.teacherAssignmentId],
      foreignColumns: [teacherAssignments.schoolId, teacherAssignments.id],
    }).onDelete("restrict"),
    check(
      "exams_availability_valid",
      sql`${table.availableFrom} IS NULL OR ${table.availableUntil} IS NULL OR ${table.availableUntil} > ${table.availableFrom}`,
    ),
    check(
      "exams_description_valid",
      sql`${table.description} IS NULL OR length(trim(${table.description})) > 0`,
    ),
    check(
      "exams_duration_valid",
      sql`(${table.durationMode} = 'timed' AND ${table.durationMinutes} BETWEEN 1 AND 600) OR (${table.durationMode} = 'untimed' AND ${table.durationMinutes} IS NULL)`,
    ),
    check(
      "exams_duration_mode_valid",
      sql`${table.durationMode} IN ('timed', 'untimed')`,
    ),
    check(
      "exams_instructions_valid",
      sql`${table.instructions} IS NULL OR length(trim(${table.instructions})) > 0`,
    ),
    check(
      "exams_passing_marks_valid",
      sql`${table.passingMarks} >= 0 AND ${table.passingMarks} <= ${table.totalMarks}`,
    ),
    check(
      "exams_status_valid",
      sql`${table.status} IN ('draft', 'published', 'closed', 'archived')`,
    ),
    check("exams_title_not_empty", sql`length(trim(${table.title})) > 0`),
    check("exams_total_marks_valid", sql`${table.totalMarks} > 0`),
    uniqueIndex("uq_exams_school_id").on(table.schoolId, table.id),
    uniqueIndex("uq_exams_schedule_assignment_identity").on(
      table.schoolId,
      table.id,
      table.teacherAssignmentId,
    ),
    index("idx_exams_school_status").on(table.schoolId, table.status),
    index("idx_exams_teacher_assignment").on(
      table.schoolId,
      table.teacherAssignmentId,
    ),
    index("idx_exams_created_by").on(table.schoolId, table.createdByMemberId),
  ],
);
