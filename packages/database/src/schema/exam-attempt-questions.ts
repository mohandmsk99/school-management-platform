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
import { examAttempts } from "./exam-attempts.js";
import { examQuestionVersions } from "./exam-question-versions.js";

export const examAttemptQuestions = pgTable(
  "exam_attempt_questions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    examId: uuid("exam_id").notNull(),
    attemptId: uuid("attempt_id").notNull(),
    questionId: uuid("question_id").notNull(),
    questionVersionId: uuid("question_version_id").notNull(),
    presentationOrder: integer("presentation_order").notNull(),
    presentedAt: timestamp("presented_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_exam_attempt_questions_attempt",
      columns: [table.schoolId, table.attemptId, table.examId],
      foreignColumns: [
        examAttempts.schoolId,
        examAttempts.id,
        examAttempts.examId,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_exam_attempt_questions_version",
      columns: [
        table.schoolId,
        table.examId,
        table.questionId,
        table.questionVersionId,
      ],
      foreignColumns: [
        examQuestionVersions.schoolId,
        examQuestionVersions.examId,
        examQuestionVersions.questionId,
        examQuestionVersions.id,
      ],
    }).onDelete("restrict"),
    check(
      "exam_attempt_questions_order_valid",
      sql`${table.presentationOrder} > 0`,
    ),
    uniqueIndex("uq_exam_attempt_questions_order").on(
      table.schoolId,
      table.attemptId,
      table.presentationOrder,
    ),
    uniqueIndex("uq_exam_attempt_questions_identity").on(
      table.schoolId,
      table.attemptId,
      table.examId,
      table.questionId,
      table.questionVersionId,
    ),
    uniqueIndex("uq_exam_attempt_questions_answer_target").on(
      table.schoolId,
      table.attemptId,
      table.examId,
      table.questionId,
      table.questionVersionId,
      table.id,
    ),
    index("idx_exam_attempt_questions_version").on(
      table.schoolId,
      table.questionVersionId,
    ),
  ],
);
