import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { examQuestions } from "./exam-questions.js";

export const examQuestionVersions = pgTable(
  "exam_question_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    examId: uuid("exam_id").notNull(),
    questionId: uuid("question_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    questionText: text("question_text").notNull(),
    questionType: varchar("question_type").notNull(),
    marks: numeric("marks").notNull(),
    questionOrder: integer("question_order").notNull(),
    status: varchar("status").notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_exam_question_versions_slot",
      columns: [table.schoolId, table.examId, table.questionId],
      foreignColumns: [
        examQuestions.schoolId,
        examQuestions.examId,
        examQuestions.id,
      ],
    }).onDelete("restrict"),
    check(
      "exam_question_versions_number_valid",
      sql`${table.versionNumber} > 0`,
    ),
    check("exam_question_versions_marks_valid", sql`${table.marks} > 0`),
    check(
      "exam_question_versions_order_valid",
      sql`${table.questionOrder} > 0`,
    ),
    check(
      "exam_question_versions_type_valid",
      sql`${table.questionType} IN ('multiple_choice', 'true_false')`,
    ),
    check(
      "exam_question_versions_status_valid",
      sql`${table.status} IN ('draft', 'published', 'retired')`,
    ),
    check(
      "exam_question_versions_publication_consistent",
      sql`(${table.status} = 'draft' AND ${table.publishedAt} IS NULL) OR (${table.status} IN ('published', 'retired') AND ${table.publishedAt} IS NOT NULL)`,
    ),
    check(
      "exam_question_versions_text_valid",
      sql`length(trim(${table.questionText})) > 0`,
    ),
    uniqueIndex("uq_exam_question_versions_number").on(
      table.schoolId,
      table.questionId,
      table.versionNumber,
    ),
    uniqueIndex("uq_exam_question_versions_exam_question_id").on(
      table.schoolId,
      table.examId,
      table.questionId,
      table.id,
    ),
    index("idx_exam_question_versions_slot_status").on(
      table.schoolId,
      table.questionId,
      table.status,
    ),
  ],
);
