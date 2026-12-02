import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "disposable classroom exam schedule exclusion",
  () => {
    let client: ReturnType<typeof postgres> | undefined;

    const db = () => {
      if (!client) {
        throw new Error("PostgreSQL test client was not initialized.");
      }
      return client;
    };

    beforeAll(async () => {
      client = postgres(databaseUrl!, {
        max: 1,
        connect_timeout: 5,
        idle_timeout: 5,
        prepare: false,
      });

      await db().unsafe(`
        CREATE EXTENSION IF NOT EXISTS btree_gist;

        CREATE TEMP TABLE exam_schedule_slots (
          id uuid PRIMARY KEY,
          school_id uuid NOT NULL,
          academic_year_id uuid NOT NULL,
          classroom_id uuid NOT NULL,
          starts_at timestamptz NOT NULL,
          ends_at timestamptz NOT NULL,
          CHECK (ends_at > starts_at),
          EXCLUDE USING gist (
            school_id WITH =,
            academic_year_id WITH =,
            classroom_id WITH =,
            tstzrange(starts_at, ends_at, '[)') WITH &&
          )
        );
      `);
    });

    afterAll(async () => {
      if (client) await client.end({ timeout: 5 });
    });

    it(
      "rejects an overlapping interval in the same school, year, and classroom",
      async () => {
        await db().unsafe(`
          INSERT INTO exam_schedule_slots VALUES (
            '40000000-0000-4000-8000-000000000001',
            '50000000-0000-4000-8000-000000000001',
            '60000000-0000-4000-8000-000000000001',
            '70000000-0000-4000-8000-000000000001',
            '2026-12-02T09:00:00Z',
            '2026-12-02T10:00:00Z'
          );
        `);

        await expect(
          db().unsafe(`
            INSERT INTO exam_schedule_slots VALUES (
              '40000000-0000-4000-8000-000000000002',
              '50000000-0000-4000-8000-000000000001',
              '60000000-0000-4000-8000-000000000001',
              '70000000-0000-4000-8000-000000000001',
              '2026-12-02T09:30:00Z',
              '2026-12-02T10:30:00Z'
            );
          `),
        ).rejects.toThrow(/conflicting key value violates exclusion constraint/);
      },
    );

    it(
      "allows adjacent half-open intervals in the same classroom",
      async () => {
        await db().unsafe(`
          INSERT INTO exam_schedule_slots VALUES
            (
              '40000000-0000-4000-8000-000000000003',
              '50000000-0000-4000-8000-000000000001',
              '60000000-0000-4000-8000-000000000001',
              '70000000-0000-4000-8000-000000000002',
              '2026-12-02T10:00:00Z',
              '2026-12-02T11:00:00Z'
            ),
            (
              '40000000-0000-4000-8000-000000000004',
              '50000000-0000-4000-8000-000000000001',
              '60000000-0000-4000-8000-000000000001',
              '70000000-0000-4000-8000-000000000002',
              '2026-12-02T11:00:00Z',
              '2026-12-02T12:00:00Z'
            );
        `);

        const rows = await db()`
          SELECT count(*)::int AS count FROM exam_schedule_slots
        `;
        expect(rows[0]?.count).toBe(3);
      },
    );

    it(
      "allows overlapping intervals in another classroom or school",
      async () => {
        await db().unsafe(`
          INSERT INTO exam_schedule_slots VALUES
            (
              '40000000-0000-4000-8000-000000000005',
              '50000000-0000-4000-8000-000000000001',
              '60000000-0000-4000-8000-000000000001',
              '70000000-0000-4000-8000-000000000003',
              '2026-12-02T09:15:00Z',
              '2026-12-02T10:15:00Z'
            ),
            (
              '40000000-0000-4000-8000-000000000006',
              '50000000-0000-4000-8000-000000000002',
              '60000000-0000-4000-8000-000000000001',
              '70000000-0000-4000-8000-000000000001',
              '2026-12-02T09:15:00Z',
              '2026-12-02T10:15:00Z'
            );
        `);

        const rows = await db()`
          SELECT count(*)::int AS count FROM exam_schedule_slots
        `;
        expect(rows[0]?.count).toBe(5);
      },
    );

    it(
      "rejects empty or reversed intervals before exclusion comparison",
      async () => {
        await expect(
          db().unsafe(`
            INSERT INTO exam_schedule_slots VALUES (
              '40000000-0000-4000-8000-000000000007',
              '50000000-0000-4000-8000-000000000001',
              '60000000-0000-4000-8000-000000000001',
              '70000000-0000-4000-8000-000000000004',
              '2026-12-02T10:00:00Z',
              '2026-12-02T10:00:00Z'
            );
          `),
        ).rejects.toThrow(/check constraint/);
      },
    );
  },
);
