import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  bigint,
  varchar,
  integer,
  jsonb,
  text,
} from "drizzle-orm/pg-core";

export const telegramUpdateLogs = pgTable(
  "telegram_update_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    telegramUpdateId: bigint("telegram_update_id", {
      mode: "bigint",
    }).notNull(),
    updateType: varchar("update_type").notNull(),
    status: varchar("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    payload: jsonb("payload"),
    errorMessage: text("error_message"),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("telegram_update_attempts_valid", sql`${table.attempts} >= 0`),
    check(
      "telegram_update_status_valid",
      sql`${table.status} IN ('pending', 'processing', 'processed', 'failed')`,
    ),
    check(
      "telegram_update_type_valid",
      sql`length(trim(${table.updateType})) > 0`,
    ),
    uniqueIndex("uq_telegram_update_id").on(table.telegramUpdateId),
    index("idx_telegram_updates_status").on(table.status, table.receivedAt),
    index("idx_telegram_updates_received").on(table.receivedAt.desc()),
  ],
);
