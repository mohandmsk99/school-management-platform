import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  boolean,
} from "drizzle-orm/pg-core";
import { examQuestionVersions } from "./exam-question-versions.js";

export const examQuestionVersionOptions = pgTable(
  "exam_question_version_options",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    examId: uuid("exam_id").notNull(),
    questionId: uuid("question_id").notNull(),
    questionVersionId: uuid("question_version_id").notNull(),
    optionText: text("option_text").notNull(),
    isCorrect: boolean("is_correct").notNull().default(false),
    optionOrder: integer("option_order").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_exam_question_version_options_version",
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
      "exam_question_version_options_order_valid",
      sql`${table.optionOrder} > 0`,
    ),
    check(
      "exam_question_version_options_text_valid",
      sql`length(trim(${table.optionText})) > 0`,
    ),
    uniqueIndex("uq_exam_question_version_options_order").on(
      table.schoolId,
      table.questionVersionId,
      table.optionOrder,
    ),
    uniqueIndex("uq_exam_question_version_options_identity").on(
      table.schoolId,
      table.questionId,
      table.questionVersionId,
      table.id,
    ),
    index("idx_exam_question_version_options_version").on(
      table.schoolId,
      table.questionVersionId,
      table.optionOrder,
    ),
  ],
);
