import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  inet,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { schools } from "./schools.js";
import { users } from "./users.js";
import { schoolMembers } from "./school-members.js";

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id"),
    actorUserId: uuid("actor_user_id"),
    actorMemberId: uuid("actor_member_id"),
    action: varchar("action").notNull(),
    entityType: varchar("entity_type").notNull(),
    entityId: uuid("entity_id"),
    oldValues: jsonb("old_values"),
    newValues: jsonb("new_values"),
    ipAddress: inet("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_audit_logs_school",
      columns: [table.schoolId],
      foreignColumns: [schools.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_audit_logs_user",
      columns: [table.actorUserId],
      foreignColumns: [users.id],
    }).onDelete("set null"),
    // Neon uses SET NULL on actor_member_id only; Drizzle currently cannot
    // represent the column-list form of ON DELETE SET NULL for this composite FK.
    foreignKey({
      name: "fk_audit_logs_member",
      columns: [table.schoolId, table.actorMemberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }),
    check(
      "audit_logs_action_valid",
      sql`length(trim(${table.action})) > 0`,
    ),
    check(
      "audit_logs_entity_type_valid",
      sql`length(trim(${table.entityType})) > 0`,
    ),
    index("idx_audit_logs_school_created").on(
      table.schoolId,
      table.createdAt.desc(),
    ),
    index("idx_audit_logs_actor").on(
      table.actorUserId,
      table.createdAt.desc(),
    ),
    index("idx_audit_logs_entity").on(
      table.schoolId,
      table.entityType,
      table.entityId,
    ),
  ],
);
