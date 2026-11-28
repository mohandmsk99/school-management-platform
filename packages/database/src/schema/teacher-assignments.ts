import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { academicYears } from "./academic-years.js";
import { classrooms } from "./classrooms.js";
import { schoolMembers } from "./school-members.js";
import { subjects } from "./subjects.js";

export const teacherAssignments = pgTable(
  "teacher_assignments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    teacherMemberId: uuid("teacher_member_id").notNull(),
    subjectId: uuid("subject_id").notNull(),
    classroomId: uuid("classroom_id").notNull(),
    status: varchar("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_teacher_assignments_classroom",
      columns: [table.schoolId, table.academicYearId, table.classroomId],
      foreignColumns: [
        classrooms.schoolId,
        classrooms.academicYearId,
        classrooms.id,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_teacher_assignments_member",
      columns: [table.schoolId, table.teacherMemberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_teacher_assignments_subject",
      columns: [table.schoolId, table.subjectId],
      foreignColumns: [subjects.schoolId, subjects.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_teacher_assignments_academic_year",
      columns: [table.schoolId, table.academicYearId],
      foreignColumns: [academicYears.schoolId, academicYears.id],
    }).onDelete("restrict"),
    check(
      "teacher_assignments_status_valid",
      sql`${table.status} IN ('active', 'inactive', 'archived')`,
    ),
    uniqueIndex("uq_teacher_assignment").on(
      table.schoolId,
      table.academicYearId,
      table.teacherMemberId,
      table.subjectId,
      table.classroomId,
    ),
    uniqueIndex("uq_teacher_assignments_school_id").on(
      table.schoolId,
      table.id,
    ),
    index("idx_teacher_assignments_teacher").on(
      table.schoolId,
      table.teacherMemberId,
      table.status,
    ),
    index("idx_teacher_assignments_classroom").on(
      table.schoolId,
      table.classroomId,
      table.subjectId,
    ),
  ],
);
