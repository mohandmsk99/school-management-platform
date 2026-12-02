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
  numeric,
} from "drizzle-orm/pg-core";
import { exams } from "./exams.js";
import { studentEnrollments } from "./student-enrollments.js";

export const examAttempts = pgTable(
  "exam_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    examId: uuid("exam_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    classroomId: uuid("classroom_id").notNull(),
    studentMemberId: uuid("student_member_id").notNull(),
    enrollmentId: uuid("enrollment_id").notNull(),
    attemptNumber: integer("attempt_number").notNull(),
    totalMarksSnapshot: numeric("total_marks_snapshot").notNull(),
    durationMinutesSnapshot: integer("duration_minutes_snapshot"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    status: varchar("status").notNull().default("in_progress"),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    earnedMarks: numeric("earned_marks"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_exam_attempts_exam",
      columns: [table.schoolId, table.examId],
      foreignColumns: [exams.schoolId, exams.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_exam_attempts_enrollment_identity",
      columns: [
        table.schoolId,
        table.academicYearId,
        table.classroomId,
        table.studentMemberId,
        table.enrollmentId,
      ],
      foreignColumns: [
        studentEnrollments.schoolId,
        studentEnrollments.academicYearId,
        studentEnrollments.classroomId,
        studentEnrollments.memberId,
        studentEnrollments.id,
      ],
    }).onDelete("restrict"),
    check(
      "exam_attempts_marks_valid",
      sql`
        ${table.earnedMarks} IS NULL OR (
          ${table.earnedMarks} >= 0 AND
          ${table.earnedMarks} <= ${table.totalMarksSnapshot}
        )
      `,
    ),
    check(
      "exam_attempts_duration_snapshot_valid",
      sql`
        (${table.durationMinutesSnapshot} IS NULL AND ${table.expiresAt} IS NULL) OR
        (
          ${table.durationMinutesSnapshot} BETWEEN 1 AND 600 AND
          ${table.expiresAt} = ${table.startedAt} + make_interval(mins => ${table.durationMinutesSnapshot})
        )
      `,
    ),
    check(
      "exam_attempts_total_marks_snapshot_valid",
      sql`${table.totalMarksSnapshot} > 0`,
    ),
    check(
      "exam_attempts_graded_marks_consistent",
      sql`
        (${table.status} = 'graded' AND ${table.earnedMarks} IS NOT NULL) OR
        (${table.status} <> 'graded' AND ${table.earnedMarks} IS NULL)
      `,
    ),
    check("exam_attempts_number_valid", sql`${table.attemptNumber} > 0`),
    check(
      "exam_attempts_status_valid",
      sql`
        ${table.status} IN (
          'in_progress',
          'submitted',
          'graded',
          'cancelled',
          'expired',
          'disconnected_submitted'
        )
      `,
    ),
    check(
      "exam_attempts_submission_valid",
      sql`
        (${table.status} = 'in_progress' AND ${table.submittedAt} IS NULL) OR
        (
          ${table.status} IN (
            'submitted',
            'graded',
            'expired',
            'disconnected_submitted'
          ) AND ${table.submittedAt} IS NOT NULL
        ) OR
        (${table.status} = 'cancelled' AND ${table.submittedAt} IS NULL)
      `,
    ),
    uniqueIndex("uq_exam_attempts_school_id").on(table.schoolId, table.id),
    uniqueIndex("uq_exam_attempts_number").on(
      table.schoolId,
      table.examId,
      table.studentMemberId,
      table.attemptNumber,
    ),
    uniqueIndex("uq_exam_attempts_school_id_exam").on(
      table.schoolId,
      table.id,
      table.examId,
    ),
    index("idx_exam_attempts_student").on(
      table.schoolId,
      table.studentMemberId,
      table.examId,
    ),
    index("idx_exam_attempts_exam_status").on(
      table.schoolId,
      table.examId,
      table.status,
    ),
  ],
);
