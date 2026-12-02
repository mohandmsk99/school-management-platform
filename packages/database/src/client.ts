import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { schema } from "./schema/index.js";

export type DatabaseClient = ReturnType<typeof createDatabaseClient>;

export function createDatabaseClient(
  connectionString = process.env.DATABASE_URL,
) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to create the database client.");
  }

  if (
    !connectionString.startsWith("postgres://") &&
    !connectionString.startsWith("postgresql://")
  ) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection URL.");
  }

  const maxConnections = Number(process.env.DB_POOL_MAX ?? 10);
  if (
    !Number.isSafeInteger(maxConnections) ||
    maxConnections < 1 ||
    maxConnections > 50
  ) {
    throw new Error("DB_POOL_MAX must be an integer between 1 and 50.");
  }

  const client = postgres(connectionString, {
    max: maxConnections,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
  });

  const db = drizzle(client, { schema });

  return {
    db,
    close: () => client.end(),
  };
}
