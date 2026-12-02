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
import { schoolMembers } from "./school-members.js";

export const examAttempts = pgTable(
  "exam_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    examId: uuid("exam_id").notNull(),
    studentMemberId: uuid("student_member_id").notNull(),
    attemptNumber: integer("attempt_number").notNull(),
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
      name: "fk_exam_attempts_student",
      columns: [table.schoolId, table.studentMemberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("restrict"),
    check(
      "exam_attempts_marks_valid",
      sql`${table.earnedMarks} IS NULL OR ${table.earnedMarks} >= 0`,
    ),
    check("exam_attempts_number_valid", sql`${table.attemptNumber} > 0`),
    check(
      "exam_attempts_status_valid",
      sql`${table.status} IN ('in_progress', 'submitted', 'graded', 'cancelled')`,
    ),
    check(
      "exam_attempts_submission_valid",
      sql`(${table.status} = 'in_progress' AND ${table.submittedAt} IS NULL) OR ${table.status} IN ('submitted', 'graded', 'cancelled')`,
    ),
    uniqueIndex("uq_exam_attempts_school_id").on(table.schoolId, table.id),
    uniqueIndex("uq_exam_attempts_number").on(
      table.schoolId,
      table.examId,
      table.studentMemberId,
      table.attemptNumber,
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
    uniqueIndex("uq_exam_attempts_school_id_exam").on(
      table.schoolId,
      table.id,
      table.examId,
    ),
  ],
);
