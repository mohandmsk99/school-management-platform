import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { exams } from "./exams.js";
import { teacherAssignments } from "./teacher-assignments.js";

// A fixed classroom interval is distinct from the exam availability window.
// A PostgreSQL exclusion constraint is added in the reviewed SQL migration.
export const examScheduleSlots = pgTable(
  "exam_schedule_slots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    classroomId: uuid("classroom_id").notNull(),
    examId: uuid("exam_id").notNull(),
    teacherAssignmentId: uuid("teacher_assignment_id").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_exam_schedule_slots_exam_assignment",
      columns: [table.schoolId, table.examId, table.teacherAssignmentId],
      foreignColumns: [
        exams.schoolId,
        exams.id,
        exams.teacherAssignmentId,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_exam_schedule_slots_classroom_assignment",
      columns: [
        table.schoolId,
        table.academicYearId,
        table.classroomId,
        table.teacherAssignmentId,
      ],
      foreignColumns: [
        teacherAssignments.schoolId,
        teacherAssignments.academicYearId,
        teacherAssignments.classroomId,
        teacherAssignments.id,
      ],
    }).onDelete("restrict"),
    check(
      "exam_schedule_slots_interval_valid",
      sql`${table.endsAt} > ${table.startsAt}`,
    ),
    uniqueIndex("uq_exam_schedule_slots_exam").on(
      table.schoolId,
      table.examId,
    ),
    index("idx_exam_schedule_slots_classroom_interval").on(
      table.schoolId,
      table.academicYearId,
      table.classroomId,
      table.startsAt,
      table.endsAt,
    ),
  ],
);
