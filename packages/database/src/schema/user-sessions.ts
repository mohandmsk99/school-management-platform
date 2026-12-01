import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { schools } from "./schools.js";
import { schoolMembers } from "./school-members.js";
import { users } from "./users.js";

export const userSessions = pgTable(
  "user_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").notNull(),
    schoolId: uuid("school_id"),
    sessionScope: varchar("session_scope").notNull(),
    tokenHash: text("token_hash").notNull(),
    sessionType: varchar("session_type").notNull(),
    sessionData: jsonb("session_data").notNull().default({}),
    status: varchar("status").notNull().default("active"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true })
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
      name: "fk_user_sessions_school",
      columns: [table.schoolId],
      foreignColumns: [schools.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_user_sessions_school_member",
      columns: [table.schoolId, table.userId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_user_sessions_user",
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    check(
      "user_sessions_scope_school_consistent",
      sql`(${table.sessionScope} = 'global' AND ${table.schoolId} IS NULL)
        OR (${table.sessionScope} = 'school' AND ${table.schoolId} IS NOT NULL)`,
    ),
    check(
      "user_sessions_status_valid",
      sql`${table.status} IN ('active', 'completed', 'expired', 'cancelled', 'revoked')`,
    ),
    check(
      "user_sessions_revocation_consistent",
      sql`(${table.status} = 'revoked' AND ${table.revokedAt} IS NOT NULL)
        OR (${table.status} <> 'revoked' AND ${table.revokedAt} IS NULL)`,
    ),
    check(
      "user_sessions_type_valid",
      sql`length(trim(${table.sessionType})) > 0`,
    ),
    uniqueIndex("uq_user_sessions_token_hash").on(table.tokenHash),
    index("idx_user_sessions_user").on(
      table.userId,
      table.status,
      table.lastActivityAt.desc(),
    ),
    index("idx_user_sessions_school").on(table.schoolId, table.status),
    index("idx_user_sessions_expiry")
      .on(table.expiresAt)
      .where(
        sql`${table.status} = 'active' AND ${table.expiresAt} IS NOT NULL`,
      ),
  ],
);
