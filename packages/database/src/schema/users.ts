import { sql } from "drizzle-orm";
import {
  check,
  pgTable,
  uniqueIndex,
  uuid,
  varchar,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    fullName: varchar("full_name").notNull(),
    email: varchar("email"),
    passwordHash: text("password_hash"),
    status: varchar("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "users_full_name_not_empty",
      sql`length(trim(${table.fullName})) > 0`,
    ),
    check(
      "users_email_not_empty",
      sql`${table.email} IS NULL OR length(trim(${table.email})) > 0`,
    ),
    check(
      "users_password_hash_not_empty",
      sql`${table.passwordHash} IS NULL OR length(trim(${table.passwordHash})) > 0`,
    ),
    check(
      "users_status_valid",
      sql`${table.status} IN ('active', 'suspended')`,
    ),
    uniqueIndex("uq_users_email_lower")
      .on(sql`lower(${table.email})`)
      .where(sql`${table.email} IS NOT NULL`),
  ],
);
