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
  bigint,
} from "drizzle-orm/pg-core";
import { schools } from "./schools.js";
import { schoolMembers } from "./school-members.js";

export const telegramMessageLogs = pgTable(
  "telegram_message_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id"),
    recipientMemberId: uuid("recipient_member_id"),
    telegramUserId: bigint("telegram_user_id", { mode: "bigint" }).notNull(),
    telegramChatId: bigint("telegram_chat_id", { mode: "bigint" }).notNull(),
    messageType: varchar("message_type").notNull(),
    referenceType: varchar("reference_type"),
    referenceId: uuid("reference_id"),
    telegramMessageId: bigint("telegram_message_id", { mode: "bigint" }),
    status: varchar("status").notNull().default("pending"),
    errorMessage: text("error_message"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_telegram_logs_recipient",
      columns: [table.schoolId, table.recipientMemberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_telegram_logs_school",
      columns: [table.schoolId],
      foreignColumns: [schools.id],
    }).onDelete("restrict"),
    check(
      "telegram_logs_message_type_valid",
      sql`length(trim(${table.messageType})) > 0`,
    ),
    check(
      "telegram_logs_status_valid",
      sql`${table.status} IN ('pending', 'sent', 'failed')`,
    ),
    check("telegram_logs_user_id_valid", sql`${table.telegramUserId} > 0`),
    index("idx_telegram_logs_recipient").on(
      table.schoolId,
      table.recipientMemberId,
      table.createdAt.desc(),
    ),
    index("idx_telegram_logs_status").on(table.status, table.createdAt),
    index("idx_telegram_logs_telegram_user").on(
      table.telegramUserId,
      table.createdAt.desc(),
    ),
  ],
);
