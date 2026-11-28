import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  timestamp,
  uuid,
  varchar,
  text,
  boolean,
} from "drizzle-orm/pg-core";
import { schoolMembers } from "./school-members.js";

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    recipientMemberId: uuid("recipient_member_id").notNull(),
    notificationType: varchar("notification_type").notNull(),
    title: varchar("title").notNull(),
    message: text("message").notNull(),
    referenceType: varchar("reference_type"),
    referenceId: uuid("reference_id"),
    isRead: boolean("is_read").notNull().default(false),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_notifications_recipient",
      columns: [table.schoolId, table.recipientMemberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("cascade"),
    check(
      "notifications_message_valid",
      sql`length(trim(${table.message})) > 0`,
    ),
    check(
      "notifications_reference_valid",
      sql`(${table.referenceType} IS NULL AND ${table.referenceId} IS NULL) OR (${table.referenceType} IS NOT NULL AND ${table.referenceId} IS NOT NULL)`,
    ),
    check("notifications_title_valid", sql`length(trim(${table.title})) > 0`),
    check(
      "notifications_type_valid",
      sql`length(trim(${table.notificationType})) > 0`,
    ),
    index("idx_notifications_recipient").on(
      table.schoolId,
      table.recipientMemberId,
      table.isRead,
      table.createdAt.desc(),
    ),
  ],
);
