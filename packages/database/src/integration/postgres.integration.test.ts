import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "disposable PostgreSQL integration environment",
  () => {
    let client: ReturnType<typeof postgres> | undefined;

    const getClient = () => {
      if (!client) {
        throw new Error("PostgreSQL test client was not initialized.");
      }
      return client;
    };

    beforeAll(() => {
      // The suite is skipped unless the isolated test database URL is supplied.
      client = postgres(databaseUrl!, {
        max: 1,
        connect_timeout: 5,
        idle_timeout: 5,
        prepare: false,
      });
    });

    afterAll(async () => {
      if (client) {
        await client.end({ timeout: 5 });
      }
    });

    it("connects to PostgreSQL and executes a parameterized query", async () => {
      const rows = await getClient()`SELECT ${1}::integer AS value`;

      expect(rows).toHaveLength(1);
      expect(rows[0]?.value).toBe(1);
    });

    it("supports transactional temporary-table operations", async () => {
      const result = await getClient().begin(async (transaction) => {
        await transaction`
          CREATE TEMPORARY TABLE integration_probe (
            value integer NOT NULL CHECK (value > 0)
          ) ON COMMIT DROP
        `;
        await transaction`INSERT INTO integration_probe (value) VALUES (7)`;
        const rows = await transaction`
          SELECT value FROM integration_probe
        `;

        return rows[0]?.value;
      });

      expect(result).toBe(7);
    });
  },
);
