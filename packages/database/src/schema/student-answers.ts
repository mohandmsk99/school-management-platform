import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  text,
  numeric,
  boolean,
} from "drizzle-orm/pg-core";
import { examAttempts } from "./exam-attempts.js";
import { examQuestions } from "./exam-questions.js";
import { questionOptions } from "./question-options.js";

export const studentAnswers = pgTable(
  "student_answers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    attemptId: uuid("attempt_id").notNull(),
    questionId: uuid("question_id").notNull(),
    selectedOptionId: uuid("selected_option_id").notNull(),
    answerText: text("answer_text"),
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
    examId: uuid("exam_id").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_student_answers_attempt_exam",
      columns: [table.schoolId, table.attemptId, table.examId],
      foreignColumns: [
        examAttempts.schoolId,
        examAttempts.id,
        examAttempts.examId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_student_answers_exam_question",
      columns: [table.schoolId, table.examId, table.questionId],
      foreignColumns: [
        examQuestions.schoolId,
        examQuestions.examId,
        examQuestions.id,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_student_answers_question_option",
      columns: [table.schoolId, table.questionId, table.selectedOptionId],
      foreignColumns: [
        questionOptions.schoolId,
        questionOptions.questionId,
        questionOptions.id,
      ],
    }).onDelete("restrict"),
    check(
      "student_answers_content_valid",
      sql`${table.selectedOptionId} IS NOT NULL AND ${table.answerText} IS NULL`,
    ),
    check(
      "student_answers_marks_valid",
      sql`${table.awardedMarks} IS NULL OR ${table.awardedMarks} >= 0`,
    ),
    check(
      "student_answers_text_valid",
      sql`${table.answerText} IS NULL OR length(trim(${table.answerText})) > 0`,
    ),
    uniqueIndex("uq_student_answers_question").on(
      table.schoolId,
      table.attemptId,
      table.questionId,
    ),
    index("idx_student_answers_attempt").on(table.schoolId, table.attemptId),
    index("idx_student_answers_question").on(table.schoolId, table.questionId),
  ],
);
