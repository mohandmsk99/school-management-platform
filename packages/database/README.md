# Database package

This package uses Drizzle ORM with PostgreSQL.js.

## Connection policy

- `DATABASE_URL`: pooled PostgreSQL URL for normal application traffic.
- `DATABASE_URL_UNPOOLED`: direct (non-pooled) PostgreSQL URL for Drizzle Kit schema/migration operations.
- Never commit either value. Use local ignored `.env` files or the deployment secret manager.
- The database client is created explicitly with `createDatabaseClient()`; importing this package does not open a connection.
- `prepare: false` is set for compatibility with transaction-pooled connections.

## Current schema mapping status

The current Drizzle schema declarations cover all **27 existing public tables on the Development branch**, as inspected for this phase. This is a count of mapped table declarations on that branch; it does **not** mean the Development and Production schemas are equivalent, that the mappings define the final unified target, or that the database is migration-ready. The documented branch drift and target-model blockers still require reconciliation before any migration work.

## Migration safety gate

The Neon Development and Production databases are existing, non-empty schemas (even though their application tables currently contain no rows). Do not run `drizzle-kit push`, `drizzle-kit migrate`, or generate an executable baseline migration from this partial mapping.

Before the first migration is generated or applied:

1. Map and compare all existing tables, columns, indexes, constraints, triggers, and routines.
2. Reconcile Development/Production differences against the approved unified schema.
3. Adopt the existing database as a reviewed baseline without recreating existing tables.
4. Generate migrations only for deliberate, reviewed deltas.
5. Test on an isolated Neon branch, then obtain separate approval before any shared Development or Production database write.

No migration files are generated in this stage, and no Neon schema changes are performed.
