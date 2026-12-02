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
import { exams } from "./exams.js";

export const examQuestions = pgTable(
  "exam_questions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    examId: uuid("exam_id").notNull(),
    questionText: text("question_text").notNull(),
    questionType: varchar("question_type").notNull(),
    marks: numeric("marks").notNull(),
    questionOrder: integer("question_order").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_exam_questions_exam",
      columns: [table.schoolId, table.examId],
      foreignColumns: [exams.schoolId, exams.id],
    }).onDelete("cascade"),
    check("exam_questions_marks_valid", sql`${table.marks} > 0`),
    check("exam_questions_order_valid", sql`${table.questionOrder} > 0`),
    check(
      "exam_questions_text_valid",
      sql`length(trim(${table.questionText})) > 0`,
    ),
    check(
      "exam_questions_type_valid",
      sql`${table.questionType} IN ('multiple_choice', 'true_false')`,
    ),
    uniqueIndex("uq_exam_questions_school_id").on(table.schoolId, table.id),
    uniqueIndex("uq_exam_questions_order").on(
      table.schoolId,
      table.examId,
      table.questionOrder,
    ),
    index("idx_exam_questions_exam").on(
      table.schoolId,
      table.examId,
      table.questionOrder,
    ),
    uniqueIndex("uq_exam_questions_school_exam_id").on(
      table.schoolId,
      table.examId,
      table.id,
    ),
  ],
);
