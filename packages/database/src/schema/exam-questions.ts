import {
  foreignKey,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { exams } from "./exams.js";

// Stable logical slot. Editable question content lives in immutable versions.
export const examQuestions = pgTable(
  "exam_questions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    examId: uuid("exam_id").notNull(),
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
    }).onDelete("restrict"),
    uniqueIndex("uq_exam_questions_school_id").on(table.schoolId, table.id),
    uniqueIndex("uq_exam_questions_school_exam_id").on(
      table.schoolId,
      table.examId,
      table.id,
    ),
    index("idx_exam_questions_exam").on(table.schoolId, table.examId),
  ],
);
