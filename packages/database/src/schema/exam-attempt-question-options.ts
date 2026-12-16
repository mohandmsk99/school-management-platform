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
} from "drizzle-orm/pg-core";
import { examAttemptQuestions } from "./exam-attempt-questions.js";
import { examQuestionVersionOptions } from "./exam-question-version-options.js";

export const examAttemptQuestionOptions = pgTable(
  "exam_attempt_question_options",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    examId: uuid("exam_id").notNull(),
    attemptId: uuid("attempt_id").notNull(),
    questionId: uuid("question_id").notNull(),
    questionVersionId: uuid("question_version_id").notNull(),
    attemptQuestionId: uuid("attempt_question_id").notNull(),
    optionId: uuid("option_id").notNull(),
    presentationOrder: integer("presentation_order").notNull(),
    presentedAt: timestamp("presented_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_exam_attempt_question_options_question",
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
      name: "fk_exam_attempt_question_options_version_option",
      columns: [
        table.schoolId,
        table.questionId,
        table.questionVersionId,
        table.optionId,
      ],
      foreignColumns: [
        examQuestionVersionOptions.schoolId,
        examQuestionVersionOptions.questionId,
        examQuestionVersionOptions.questionVersionId,
        examQuestionVersionOptions.id,
      ],
    }).onDelete("restrict"),
    check(
      "exam_attempt_question_options_order_valid",
      sql`${table.presentationOrder} > 0`,
    ),
    uniqueIndex("uq_exam_attempt_question_options_order").on(
      table.schoolId,
      table.attemptQuestionId,
      table.presentationOrder,
    ),
    uniqueIndex("uq_exam_attempt_question_options_option").on(
      table.schoolId,
      table.attemptQuestionId,
      table.optionId,
    ),
    uniqueIndex("uq_exam_attempt_question_options_answer_target").on(
      table.schoolId,
      table.attemptId,
      table.examId,
      table.questionId,
      table.questionVersionId,
      table.attemptQuestionId,
      table.id,
    ),
    index("idx_exam_attempt_question_options_attempt_question").on(
      table.schoolId,
      table.attemptQuestionId,
    ),
  ],
);
