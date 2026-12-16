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

export const studentEnrollments = pgTable(
  "student_enrollments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    memberId: uuid("member_id").notNull(),
    classroomId: uuid("classroom_id").notNull(),
    status: varchar("status").notNull().default("active"),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_enrollments_academic_year",
      columns: [table.schoolId, table.academicYearId],
      foreignColumns: [academicYears.schoolId, academicYears.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_enrollments_classroom",
      columns: [table.schoolId, table.academicYearId, table.classroomId],
      foreignColumns: [
        classrooms.schoolId,
        classrooms.academicYearId,
        classrooms.id,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_enrollments_membership",
      columns: [table.schoolId, table.memberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("restrict"),
    check(
      "student_enrollments_status_valid",
      sql`${table.status} IN ('active', 'completed', 'withdrawn')`,
    ),
    uniqueIndex("uq_enrollment_student_year").on(
      table.schoolId,
      table.academicYearId,
      table.memberId,
    ),
    uniqueIndex("uq_enrollment_school_id").on(table.schoolId, table.id),
    uniqueIndex("uq_student_enrollments_school_year_id").on(
      table.schoolId,
      table.academicYearId,
      table.id,
    ),
    uniqueIndex("uq_student_enrollments_exam_identity").on(
      table.schoolId,
      table.academicYearId,
      table.classroomId,
      table.memberId,
      table.id,
    ),
    index("idx_enrollments_classroom").on(
      table.schoolId,
      table.classroomId,
      table.status,
    ),
    index("idx_enrollments_member").on(table.schoolId, table.memberId),
  ],
);
