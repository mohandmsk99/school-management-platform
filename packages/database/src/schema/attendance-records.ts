import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  text,
} from "drizzle-orm/pg-core";
import { studentEnrollments } from "./student-enrollments.js";
import { schoolMembers } from "./school-members.js";

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    enrollmentId: uuid("enrollment_id").notNull(),
    attendanceDate: date("attendance_date", { mode: "string" }).notNull(),
    status: varchar("status").notNull(),
    recordedByMemberId: uuid("recorded_by_member_id").notNull(),
    notes: text("notes"),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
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
      name: "fk_attendance_enrollment",
      columns: [table.schoolId, table.academicYearId, table.enrollmentId],
      foreignColumns: [
        studentEnrollments.schoolId,
        studentEnrollments.academicYearId,
        studentEnrollments.id,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_attendance_recorder",
      columns: [table.schoolId, table.recordedByMemberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("restrict"),
    check(
      "attendance_status_valid",
      sql`${table.status} IN ('present', 'absent', 'late', 'excused')`,
    ),
    check(
      "attendance_notes_valid",
      sql`${table.notes} IS NULL OR length(trim(${table.notes})) > 0`,
    ),
    uniqueIndex("uq_attendance_student_date").on(
      table.schoolId,
      table.enrollmentId,
      table.attendanceDate,
    ),
    index("idx_attendance_date").on(
      table.schoolId,
      table.attendanceDate,
      table.status,
    ),
    index("idx_attendance_enrollment").on(
      table.schoolId,
      table.enrollmentId,
      table.attendanceDate.desc(),
    ),
  ],
);
