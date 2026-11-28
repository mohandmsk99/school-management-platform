import "dotenv/config";
import { defineConfig } from "drizzle-kit";

const migrationUrl = process.env.DATABASE_URL_UNPOOLED;
if (!migrationUrl) {
  throw new Error(
    "DATABASE_URL_UNPOOLED is required for schema migrations (direct, non-pooled connection).",
  );
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dbCredentials: {
    url: migrationUrl,
  },
  schemaFilter: ["public"],
  strict: true,
  verbose: true,
});
