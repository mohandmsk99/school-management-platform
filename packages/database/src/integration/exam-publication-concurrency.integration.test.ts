import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "two-session exam publication concurrency",
  () => {
    const schemaName = `exam_concurrency_${randomUUID().replaceAll("-", "")}`;
    let observer: ReturnType<typeof postgres> | undefined;
    let mutator: ReturnType<typeof postgres> | undefined;
    let publisher: ReturnType<typeof postgres> | undefined;

    const observerDb = () => {
      if (!observer) throw new Error("Observer connection is not initialized.");
      return observer;
    };
    const mutatorDb = () => {
      if (!mutator) throw new Error("Mutator connection is not initialized.");
      return mutator;
    };
    const publisherDb = () => {
      if (!publisher) throw new Error("Publisher connection is unavailable.");
      return publisher;
    };

    const waitForLock = async (applicationName: string) => {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const rows = await observerDb()`
          SELECT application_name, wait_event_type, query
          FROM pg_stat_activity
          WHERE application_name = ${applicationName}
            AND wait_event_type = 'Lock'
            AND state = 'active'
        `;
        if (rows.length > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      const activity = await observerDb()`
        SELECT application_name, state, wait_event_type, query
        FROM pg_stat_activity
        WHERE application_name = ${applicationName}
      `;
      throw new Error(
        `Lock wait timeout: ${applicationName}; ${JSON.stringify(activity)}`,
      );
    };

    beforeAll(async () => {
      observer = postgres(databaseUrl!, {
        max: 1,
        connect_timeout: 5,
        idle_timeout: 0,
        prepare: false,
      });
      mutator = postgres(databaseUrl!, {
        max: 1,
        connect_timeout: 5,
        idle_timeout: 0,
        prepare: false,
      });
      publisher = postgres(databaseUrl!, {
        max: 1,
        connect_timeout: 5,
        idle_timeout: 0,
        prepare: false,
      });

      await observerDb().unsafe(`CREATE SCHEMA ${schemaName}`);
      for (const connection of [observerDb(), mutatorDb(), publisherDb()]) {
        await connection.unsafe(`SET search_path TO ${schemaName}, public`);
      }
      await mutatorDb().unsafe(
        "SET application_name = 'exam_concurrency_mutator'",
      );
      await publisherDb().unsafe(
        "SET application_name = 'exam_concurrency_publisher'",
      );

      await observerDb().unsafe(`
        CREATE TABLE exam_questions (
          id uuid PRIMARY KEY
        );
        CREATE TABLE exam_question_versions (
          id uuid PRIMARY KEY,
          question_id uuid NOT NULL REFERENCES exam_questions(id),
          question_type text NOT NULL CHECK (
            question_type IN ('multiple_choice', 'true_false')
          ),
          published boolean NOT NULL DEFAULT false
        );
        CREATE TABLE exam_question_version_options (
          id uuid PRIMARY KEY,
          question_version_id uuid NOT NULL
            REFERENCES exam_question_versions(id),
          option_text text NOT NULL,
          is_correct boolean NOT NULL
        );

        CREATE FUNCTION guard_option_mutation()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        DECLARE
          target_version_id uuid;
          target_question_id uuid;
          is_published boolean;
        BEGIN
          IF TG_OP = 'UPDATE'
            AND NEW.question_version_id <> OLD.question_version_id THEN
            RAISE EXCEPTION 'an option cannot be moved between versions';
          END IF;
          target_version_id := CASE
            WHEN TG_OP = 'DELETE' THEN OLD.question_version_id
            ELSE NEW.question_version_id
          END;
          SELECT question_id INTO target_question_id
          FROM exam_question_versions
          WHERE id = target_version_id;
          PERFORM 1 FROM exam_questions
          WHERE id = target_question_id
          FOR UPDATE;
          SELECT published INTO is_published
          FROM exam_question_versions
          WHERE id = target_version_id;
          IF is_published THEN
            RAISE EXCEPTION 'published question version options are immutable';
          END IF;
          IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
          RETURN NEW;
        END;
        $$;

        CREATE TRIGGER guard_option_mutation
        BEFORE INSERT OR UPDATE OR DELETE
        ON exam_question_version_options
        FOR EACH ROW EXECUTE FUNCTION guard_option_mutation();

        CREATE FUNCTION publish_question_version(target_version_id uuid)
        RETURNS void
        LANGUAGE plpgsql
        AS $$
        DECLARE
          target_question_id uuid;
          target_type text;
          already_published boolean;
          option_count integer;
          correct_count integer;
        BEGIN
          SELECT question_id INTO target_question_id
          FROM exam_question_versions
          WHERE id = target_version_id;
          IF NOT FOUND THEN
            RAISE EXCEPTION 'question version does not exist';
          END IF;
          PERFORM 1 FROM exam_questions
          WHERE id = target_question_id
          FOR UPDATE;
          SELECT question_type, published
          INTO target_type, already_published
          FROM exam_question_versions
          WHERE id = target_version_id
          FOR UPDATE;
          IF already_published THEN RAISE EXCEPTION 'already published'; END IF;
          SELECT count(*), count(*) FILTER (WHERE is_correct)
          INTO option_count, correct_count
          FROM exam_question_version_options
          WHERE question_version_id = target_version_id;
          IF correct_count <> 1 THEN
            RAISE EXCEPTION 'exactly one correct option required';
          END IF;
          IF target_type = 'multiple_choice' AND option_count < 2 THEN
            RAISE EXCEPTION 'multiple-choice requires two options';
          END IF;
          UPDATE exam_question_versions SET published = true
          WHERE id = target_version_id;
        END;
        $$;

        INSERT INTO exam_questions VALUES
          ('81000000-0000-4000-8000-000000000001'),
          ('81000000-0000-4000-8000-000000000002');
        INSERT INTO exam_question_versions VALUES
          (
            '82000000-0000-4000-8000-000000000001',
            '81000000-0000-4000-8000-000000000001',
            'multiple_choice',
            false
          ),
          (
            '82000000-0000-4000-8000-000000000002',
            '81000000-0000-4000-8000-000000000002',
            'multiple_choice',
            false
          );
        INSERT INTO exam_question_version_options VALUES
          (
            '83000000-0000-4000-8000-000000000003',
            '82000000-0000-4000-8000-000000000002',
            'Correct',
            true
          ),
          (
            '83000000-0000-4000-8000-000000000004',
            '82000000-0000-4000-8000-000000000002',
            'Distractor',
            false
          );
      `);
    });

    afterAll(async () => {
      if (mutator) {
        await mutator.unsafe("ROLLBACK").catch(() => undefined);
        await mutator.end({ timeout: 5 });
      }
      if (publisher) {
        await publisher.unsafe("ROLLBACK").catch(() => undefined);
        await publisher.end({ timeout: 5 });
      }
      if (observer) {
        await observer.unsafe(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
        await observer.end({ timeout: 5 });
      }
    });

    const deferred = () => {
      let resolve!: () => void;
      const promise = new Promise<void>((done) => {
        resolve = done;
      });
      return { promise, resolve };
    };

    it(
      "serializes option insertion before publication",
      async () => {
        const mutationReady = deferred();
        const allowMutationCommit = deferred();

        const mutation = mutatorDb().begin(async (tx) => {
          await tx.unsafe(`
            INSERT INTO exam_question_version_options VALUES
              (
                '83000000-0000-4000-8000-000000000001',
                '82000000-0000-4000-8000-000000000001',
                'Correct',
                true
              ),
              (
                '83000000-0000-4000-8000-000000000002',
                '82000000-0000-4000-8000-000000000001',
                'Distractor',
                false
              )
          `);
          mutationReady.resolve();
          await allowMutationCommit.promise;
        });

        await mutationReady.promise;
        const publish = publisherDb().begin(async (tx) => {
          await tx.unsafe(`
            SELECT publish_question_version(
              '82000000-0000-4000-8000-000000000001'
            )
          `);
        });

        await waitForLock("exam_concurrency_publisher");
        allowMutationCommit.resolve();
        await Promise.all([mutation, publish]);

        const rows = await observerDb()`
          SELECT published FROM exam_question_versions
          WHERE id = '82000000-0000-4000-8000-000000000001'
        `;
        expect(rows[0]?.published).toBe(true);
      },
      15000,
    );

    it(
      "rejects an option mutation after publication",
      async () => {
        const publicationReady = deferred();
        const allowPublicationCommit = deferred();

        const publish = publisherDb().begin(async (tx) => {
          await tx.unsafe(`
            SELECT publish_question_version(
              '82000000-0000-4000-8000-000000000002'
            )
          `);
          publicationReady.resolve();
          await allowPublicationCommit.promise;
        });

        await publicationReady.promise;
        const mutation = mutatorDb().begin(async (tx) => {
          await tx.unsafe(`
            INSERT INTO exam_question_version_options VALUES (
              '83000000-0000-4000-8000-000000000005',
              '82000000-0000-4000-8000-000000000002',
              'Late option',
              false
            )
          `);
        });

        await waitForLock("exam_concurrency_mutator");
        allowPublicationCommit.resolve();
        await publish;
        await expect(mutation).rejects.toThrow(/immutable/);

        const rows = await observerDb()`
          SELECT count(*)::int AS count
          FROM exam_question_version_options
          WHERE question_version_id = '82000000-0000-4000-8000-000000000002'
        `;
        expect(rows[0]?.count).toBe(2);
      },
      15000,
    );
  },
);
