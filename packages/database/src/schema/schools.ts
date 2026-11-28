import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  uniqueIndex,
  uuid,
  varchar,
  timestamp,
} from "drizzle-orm/pg-core";

export const schools = pgTable(
  "schools",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name").notNull(),
    slug: varchar("slug").notNull(),
    status: varchar("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("schools_name_not_empty", sql`length(trim(${table.name})) > 0`),
    check(
      "schools_slug_format",
      sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    check(
      "schools_status_valid",
      sql`${table.status} IN ('active', 'suspended', 'pending')`,
    ),
    uniqueIndex("schools_slug_key").on(table.slug),
    index("idx_schools_status").on(table.status),
  ],
);
