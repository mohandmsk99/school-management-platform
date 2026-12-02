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
  varchar,
} from "drizzle-orm/pg-core";
import { exams } from "./exams.js";

export const examSettings = pgTable(
  "exam_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    examId: uuid("exam_id").notNull(),
    attemptLimitMode: varchar("attempt_limit_mode").notNull().default("finite"),
    maxAttempts: integer("max_attempts").default(1),
    scoringPolicy: varchar("scoring_policy").notNull().default("latest"),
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
      "exam_settings_attempt_limit_valid",
      sql`(${table.attemptLimitMode} = 'finite' AND ${table.maxAttempts} BETWEEN 1 AND 20) OR (${table.attemptLimitMode} = 'unlimited' AND ${table.maxAttempts} IS NULL)`,
    ),
    check(
      "exam_settings_attempt_limit_mode_valid",
      sql`${table.attemptLimitMode} IN ('finite', 'unlimited')`,
    ),
    check(
      "exam_settings_scoring_policy_valid",
      sql`${table.scoringPolicy} IN ('highest', 'latest', 'average')`,
    ),
    uniqueIndex("uq_exam_settings_exam").on(table.schoolId, table.examId),
  ],
);
