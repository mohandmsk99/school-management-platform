import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  numeric,
  boolean,
} from "drizzle-orm/pg-core";
import { examAttemptQuestions } from "./exam-attempt-questions.js";
import { examQuestionVersionOptions } from "./exam-question-version-options.js";

export const studentAnswers = pgTable(
  "student_answers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    attemptId: uuid("attempt_id").notNull(),
    examId: uuid("exam_id").notNull(),
    questionId: uuid("question_id").notNull(),
    questionVersionId: uuid("question_version_id").notNull(),
    attemptQuestionId: uuid("attempt_question_id").notNull(),
    selectedOptionId: uuid("selected_option_id").notNull(),
    isCorrect: boolean("is_correct"),
    awardedMarks: numeric("awarded_marks"),
    answeredAt: timestamp("answered_at", { withTimezone: true })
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
      name: "fk_student_answers_presented_question",
      columns: [
        table.schoolId,
        table.attemptId,
        table.examId,
        table.questionId,
        table.questionVersionId,
        table.attemptQuestionId,
      ],
      foreignColumns: [
        examAttemptQuestions.schoolId,
        examAttemptQuestions.attemptId,
        examAttemptQuestions.examId,
        examAttemptQuestions.questionId,
        examAttemptQuestions.questionVersionId,
        examAttemptQuestions.id,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_student_answers_version_option",
      columns: [
        table.schoolId,
        table.questionId,
        table.questionVersionId,
        table.selectedOptionId,
      ],
      foreignColumns: [
        examQuestionVersionOptions.schoolId,
        examQuestionVersionOptions.questionId,
        examQuestionVersionOptions.questionVersionId,
        examQuestionVersionOptions.id,
      ],
    }).onDelete("restrict"),
    check(
      "student_answers_marks_valid",
      sql`${table.awardedMarks} IS NULL OR ${table.awardedMarks} >= 0`,
    ),
    uniqueIndex("uq_student_answers_attempt_question").on(
      table.schoolId,
      table.attemptId,
      table.attemptQuestionId,
    ),
    index("idx_student_answers_attempt").on(table.schoolId, table.attemptId),
    index("idx_student_answers_question_version").on(
      table.schoolId,
      table.questionVersionId,
    ),
  ],
);
