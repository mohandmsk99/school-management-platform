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
  text,
  boolean,
} from "drizzle-orm/pg-core";
import { examQuestions } from "./exam-questions.js";

export const questionOptions = pgTable(
  "question_options",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    questionId: uuid("question_id").notNull(),
    optionText: text("option_text").notNull(),
    isCorrect: boolean("is_correct").notNull().default(false),
    optionOrder: integer("option_order").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_question_options_question",
      columns: [table.schoolId, table.questionId],
      foreignColumns: [examQuestions.schoolId, examQuestions.id],
    }).onDelete("cascade"),
    check("question_options_order_valid", sql`${table.optionOrder} > 0`),
    check(
      "question_options_text_valid",
      sql`length(trim(${table.optionText})) > 0`,
    ),
    uniqueIndex("uq_question_options_school_id").on(table.schoolId, table.id),
    uniqueIndex("uq_question_options_order").on(
      table.schoolId,
      table.questionId,
      table.optionOrder,
    ),
    index("idx_question_options_question").on(
      table.schoolId,
      table.questionId,
      table.optionOrder,
    ),
    uniqueIndex("uq_question_options_school_question_id").on(
      table.schoolId,
      table.questionId,
      table.id,
    ),
  ],
);
