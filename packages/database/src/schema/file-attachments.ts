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
  text,
  bigint,
} from "drizzle-orm/pg-core";
import { schools } from "./schools.js";
import { schoolMembers } from "./school-members.js";

export const fileAttachments = pgTable(
  "file_attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id").notNull(),
    uploadedByMemberId: uuid("uploaded_by_member_id").notNull(),
    entityType: varchar("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    originalFilename: varchar("original_filename").notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: varchar("mime_type").notNull(),
    fileSizeBytes: bigint("file_size_bytes", { mode: "bigint" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "fk_file_attachments_school",
      columns: [table.schoolId],
      foreignColumns: [schools.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_file_attachments_uploader",
      columns: [table.schoolId, table.uploadedByMemberId],
      foreignColumns: [schoolMembers.schoolId, schoolMembers.id],
    }).onDelete("restrict"),
    check(
      "file_attachments_entity_valid",
      sql`length(trim(${table.entityType})) > 0`,
    ),
    check(
      "file_attachments_filename_valid",
      sql`length(trim(${table.originalFilename})) > 0`,
    ),
    check(
      "file_attachments_mime_valid",
      sql`length(trim(${table.mimeType})) > 0`,
    ),
    check("file_attachments_size_valid", sql`${table.fileSizeBytes} > 0`),
    check(
      "file_attachments_storage_key_valid",
      sql`length(trim(${table.storageKey})) > 0`,
    ),
    index("idx_file_attachments_entity").on(
      table.schoolId,
      table.entityType,
      table.entityId,
    ),
    index("idx_file_attachments_uploader").on(
      table.schoolId,
      table.uploadedByMemberId,
      table.createdAt.desc(),
    ),
    uniqueIndex("uq_file_attachments_storage_key").on(table.storageKey),
  ],
);
