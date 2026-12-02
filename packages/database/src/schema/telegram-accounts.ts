import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  uniqueIndex,
  uuid,
  varchar,
  bigint,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";
import { users } from "./users.js";

export const telegramAccounts = pgTable(
  "telegram_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").notNull(),
    telegramUserId: bigint("telegram_user_id", { mode: "number" }).notNull(),
    telegramUsername: varchar("telegram_username"),
    firstName: varchar("first_name"),
    lastName: varchar("last_name"),
    languageCode: varchar("language_code"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_telegram_accounts_user",
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    check("telegram_user_id_positive", sql`${table.telegramUserId} > 0`),
    uniqueIndex("uq_telegram_accounts_user").on(table.userId),
    uniqueIndex("uq_telegram_accounts_telegram_id").on(table.telegramUserId),
    index("idx_telegram_accounts_active").on(table.isActive),
  ],
);
