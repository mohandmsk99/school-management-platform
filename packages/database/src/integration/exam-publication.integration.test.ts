import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("disposable exam publication contract", () => {
  let client: ReturnType<typeof postgres> | undefined;

  const getClient = () => {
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

    await client.unsafe(`
      CREATE TEMP TABLE exam_questions (
        id uuid PRIMARY KEY
      );

      CREATE TEMP TABLE exam_question_versions (
        id uuid PRIMARY KEY,
        question_id uuid NOT NULL REFERENCES exam_questions(id),
        question_type text NOT NULL CHECK (
          question_type IN ('multiple_choice', 'true_false')
        ),
        published boolean NOT NULL DEFAULT false
      );

      CREATE TEMP TABLE exam_question_version_options (
        id uuid PRIMARY KEY,
        question_version_id uuid NOT NULL
          REFERENCES exam_question_versions(id),
        option_text text NOT NULL CHECK (length(trim(option_text)) > 0),
        option_order integer NOT NULL CHECK (option_order > 0),
        is_correct boolean NOT NULL,
        UNIQUE (question_version_id, option_order)
      );

      INSERT INTO exam_questions (id) VALUES
        ('10000000-0000-4000-8000-000000000001'),
        ('10000000-0000-4000-8000-000000000002'),
        ('10000000-0000-4000-8000-000000000003'),
        ('10000000-0000-4000-8000-000000000004'),
        ('10000000-0000-4000-8000-000000000005'),
        ('10000000-0000-4000-8000-000000000006');

      INSERT INTO exam_question_versions (id, question_id, question_type) VALUES
        (
          '20000000-0000-4000-8000-000000000001',
          '10000000-0000-4000-8000-000000000001',
          'multiple_choice'
        ),
        (
          '20000000-0000-4000-8000-000000000002',
          '10000000-0000-4000-8000-000000000002',
          'multiple_choice'
        ),
        (
          '20000000-0000-4000-8000-000000000003',
          '10000000-0000-4000-8000-000000000003',
          'multiple_choice'
        ),
        (
          '20000000-0000-4000-8000-000000000004',
          '10000000-0000-4000-8000-000000000004',
          'true_false'
        ),
        (
          '20000000-0000-4000-8000-000000000005',
          '10000000-0000-4000-8000-000000000005',
          'true_false'
        ),
        (
          '20000000-0000-4000-8000-000000000006',
          '10000000-0000-4000-8000-000000000006',
          'multiple_choice'
        );

      CREATE FUNCTION pg_temp.guard_draft_option_mutation()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      DECLARE
        target_version_id uuid;
        target_question_id uuid;
        version_is_published boolean;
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
        FROM pg_temp.exam_question_versions
        WHERE id = target_version_id;

        PERFORM 1
        FROM pg_temp.exam_questions
        WHERE id = target_question_id
        FOR UPDATE;

        SELECT published INTO version_is_published
        FROM pg_temp.exam_question_versions
        WHERE id = target_version_id;

        IF version_is_published THEN
          RAISE EXCEPTION 'published question version options are immutable';
        END IF;

        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END;
      $$;

      CREATE TRIGGER guard_exam_question_options
      BEFORE INSERT OR UPDATE OR DELETE
      ON exam_question_version_options
      FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_draft_option_mutation();

      CREATE FUNCTION pg_temp.publish_question_version(target_version_id uuid)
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
        SELECT question_id
        INTO target_question_id
        FROM pg_temp.exam_question_versions
        WHERE id = target_version_id;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'question version does not exist';
        END IF;

        PERFORM 1
        FROM pg_temp.exam_questions
        WHERE id = target_question_id
        FOR UPDATE;

        SELECT question_type, published
        INTO target_type, already_published
        FROM pg_temp.exam_question_versions
        WHERE id = target_version_id
        FOR UPDATE;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'question version does not exist';
        END IF;

        IF already_published THEN
          RAISE EXCEPTION 'question version is already published';
        END IF;

        SELECT count(*), count(*) FILTER (WHERE is_correct)
        INTO option_count, correct_count
        FROM pg_temp.exam_question_version_options
        WHERE question_version_id = target_version_id;

        IF correct_count <> 1 THEN
          RAISE EXCEPTION 'a published version must have exactly one correct option';
        END IF;

        IF target_type = 'multiple_choice' AND option_count < 2 THEN
          RAISE EXCEPTION 'multiple-choice versions require at least two options';
        END IF;

        IF target_type = 'true_false' AND option_count <> 2 THEN
          RAISE EXCEPTION 'true/false versions require exactly two options';
        END IF;

        UPDATE pg_temp.exam_question_versions
        SET published = true
        WHERE id = target_version_id;
      END;
      $$;
    `);
  });

  afterAll(async () => {
    if (client) {
      await client.end({ timeout: 5 });
    }
  });

  it("publishes a multiple-choice version with at least two options and one correct answer", async () => {
    await getClient().unsafe(`
      INSERT INTO exam_question_version_options VALUES
        (
          '30000000-0000-4000-8000-000000000001',
          '20000000-0000-4000-8000-000000000001',
          'Correct answer', 1, true
        ),
        (
          '30000000-0000-4000-8000-000000000002',
          '20000000-0000-4000-8000-000000000001',
          'Distractor', 2, false
        );
      SELECT pg_temp.publish_question_version(
        '20000000-0000-4000-8000-000000000001'
      );
    `);

    const rows = await getClient()`
      SELECT published FROM exam_question_versions
      WHERE id = '20000000-0000-4000-8000-000000000001'
    `;
    expect(rows[0]?.published).toBe(true);
  });

  it("rejects publication when there are no options", async () => {
    await expect(
      getClient()`
        SELECT pg_temp.publish_question_version(
          '20000000-0000-4000-8000-000000000002'
        )
      `,
    ).rejects.toThrow(/exactly one correct option/);
  });

  it("rejects publication when multiple options are marked correct", async () => {
    await getClient().unsafe(`
      INSERT INTO exam_question_version_options VALUES
        (
          '30000000-0000-4000-8000-000000000003',
          '20000000-0000-4000-8000-000000000003',
          'Correct one', 1, true
        ),
        (
          '30000000-0000-4000-8000-000000000004',
          '20000000-0000-4000-8000-000000000003',
          'Correct two', 2, true
        );
    `);

    await expect(
      getClient()`
        SELECT pg_temp.publish_question_version(
          '20000000-0000-4000-8000-000000000003'
        )
      `,
    ).rejects.toThrow(/exactly one correct option/);
  });

  it("rejects a multiple-choice version with only one option", async () => {
    await getClient().unsafe(`
      INSERT INTO exam_question_version_options VALUES (
        '30000000-0000-4000-8000-000000000005',
        '20000000-0000-4000-8000-000000000006',
        'Only option', 1, true
      );
    `);

    await expect(
      getClient()`
        SELECT pg_temp.publish_question_version(
          '20000000-0000-4000-8000-000000000006'
        )
      `,
    ).rejects.toThrow(/at least two options/);
  });

  it("publishes a true/false version with exactly two options and one correct answer", async () => {
    await getClient().unsafe(`
      INSERT INTO exam_question_version_options VALUES
        (
          '30000000-0000-4000-8000-000000000006',
          '20000000-0000-4000-8000-000000000004',
          'True', 1, true
        ),
        (
          '30000000-0000-4000-8000-000000000007',
          '20000000-0000-4000-8000-000000000004',
          'False', 2, false
        );
      SELECT pg_temp.publish_question_version(
        '20000000-0000-4000-8000-000000000004'
      );
    `);

    const rows = await getClient()`
      SELECT published FROM exam_question_versions
      WHERE id = '20000000-0000-4000-8000-000000000004'
    `;
    expect(rows[0]?.published).toBe(true);
  });

  it("rejects a true/false version with more than two options", async () => {
    await getClient().unsafe(`
      INSERT INTO exam_question_version_options VALUES
        (
          '30000000-0000-4000-8000-000000000008',
          '20000000-0000-4000-8000-000000000005',
          'True', 1, true
        ),
        (
          '30000000-0000-4000-8000-000000000009',
          '20000000-0000-4000-8000-000000000005',
          'False', 2, false
        ),
        (
          '30000000-0000-4000-8000-000000000010',
          '20000000-0000-4000-8000-000000000005',
          'Maybe', 3, false
        );
    `);

    await expect(
      getClient()`
        SELECT pg_temp.publish_question_version(
          '20000000-0000-4000-8000-000000000005'
        )
      `,
    ).rejects.toThrow(/exactly two options/);
  });

  it("rejects option changes after publication", async () => {
    await expect(
      getClient()`
        INSERT INTO exam_question_version_options VALUES (
          '30000000-0000-4000-8000-000000000011',
          '20000000-0000-4000-8000-000000000001',
          'Late option', 3, false
        )
      `,
    ).rejects.toThrow(/immutable/);
  });
});
