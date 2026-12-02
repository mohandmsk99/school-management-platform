import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  integer,
  boolean,
} from "drizzle-orm/pg-core";
import { exams } from "./exams.js";

export const examSettings = pgTable(
  "exam_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    examId: uuid("exam_id").notNull(),
    maxAttempts: integer("max_attempts").notNull().default(1),
    shuffleQuestions: boolean("shuffle_questions").notNull().default(false),
    shuffleOptions: boolean("shuffle_options").notNull().default(false),
    showResultImmediately: boolean("show_result_immediately")
      .notNull()
      .default(false),
    showCorrectAnswers: boolean("show_correct_answers")
      .notNull()
      .default(false),
    allowReview: boolean("allow_review").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_exam_settings_exam",
      columns: [table.schoolId, table.examId],
      foreignColumns: [exams.schoolId, exams.id],
    }).onDelete("cascade"),
    check(
      "exam_settings_max_attempts_valid",
      sql`${table.maxAttempts} >= 1 AND ${table.maxAttempts} <= 20`,
    ),
    uniqueIndex("uq_exam_settings_exam").on(table.schoolId, table.examId),
  ],
);
