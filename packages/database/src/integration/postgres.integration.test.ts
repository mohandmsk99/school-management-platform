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

    beforeAll(async () => {
      client = postgres(databaseUrl!, {
        max: 1,
        connect_timeout: 5,
        idle_timeout: 5,
        prepare: false,
      });

      await client.unsafe(`
        CREATE TEMP TABLE teacher_assignments (
          id uuid PRIMARY KEY,
          school_id uuid NOT NULL,
          academic_year_id uuid NOT NULL,
          classroom_id uuid NOT NULL,
          UNIQUE (school_id, academic_year_id, classroom_id, id)
        );

        CREATE TEMP TABLE exams (
          id uuid PRIMARY KEY,
          school_id uuid NOT NULL,
          academic_year_id uuid NOT NULL,
          classroom_id uuid NOT NULL,
          teacher_assignment_id uuid NOT NULL,
          UNIQUE (school_id, id),
          UNIQUE (school_id, id, academic_year_id, classroom_id),
          FOREIGN KEY (
            school_id, academic_year_id, classroom_id, teacher_assignment_id
          ) REFERENCES teacher_assignments (
            school_id, academic_year_id, classroom_id, id
          )
        );

        CREATE TEMP TABLE student_enrollments (
          id uuid PRIMARY KEY,
          school_id uuid NOT NULL,
          academic_year_id uuid NOT NULL,
          classroom_id uuid NOT NULL,
          member_id uuid NOT NULL,
          status text NOT NULL,
          UNIQUE (
            school_id, academic_year_id, classroom_id, member_id, id
          )
        );

        CREATE TEMP TABLE exam_attempts (
          id uuid PRIMARY KEY,
          school_id uuid NOT NULL,
          exam_id uuid NOT NULL,
          academic_year_id uuid NOT NULL,
          classroom_id uuid NOT NULL,
          student_member_id uuid NOT NULL,
          enrollment_id uuid NOT NULL,
          UNIQUE (school_id, id, exam_id),
          FOREIGN KEY (
            school_id, exam_id, academic_year_id, classroom_id
          ) REFERENCES exams (
            school_id, id, academic_year_id, classroom_id
          ),
          FOREIGN KEY (
            school_id, academic_year_id, classroom_id,
            student_member_id, enrollment_id
          ) REFERENCES student_enrollments (
            school_id, academic_year_id, classroom_id, member_id, id
          )
        );

        CREATE TEMP TABLE exam_questions (
          id uuid PRIMARY KEY,
          school_id uuid NOT NULL,
          exam_id uuid NOT NULL,
          UNIQUE (school_id, exam_id, id),
          FOREIGN KEY (school_id, exam_id)
            REFERENCES exams (school_id, id)
        );

        CREATE TEMP TABLE exam_question_versions (
          id uuid PRIMARY KEY,
          school_id uuid NOT NULL,
          exam_id uuid NOT NULL,
          question_id uuid NOT NULL,
          published boolean NOT NULL DEFAULT false,
          prompt text NOT NULL,
          UNIQUE (school_id, id),
          UNIQUE (school_id, question_id, id),
          UNIQUE (school_id, exam_id, question_id, id),
          FOREIGN KEY (school_id, exam_id, question_id)
            REFERENCES exam_questions (school_id, exam_id, id)
        );

        CREATE TEMP TABLE exam_question_version_options (
          id uuid PRIMARY KEY,
          school_id uuid NOT NULL,
          question_version_id uuid NOT NULL,
          option_text text NOT NULL,
          is_correct boolean NOT NULL,
          UNIQUE (school_id, question_version_id, id),
          FOREIGN KEY (school_id, question_version_id)
            REFERENCES exam_question_versions (school_id, id)
        );

        CREATE TEMP TABLE exam_attempt_questions (
          id uuid PRIMARY KEY,
          school_id uuid NOT NULL,
          attempt_id uuid NOT NULL,
          exam_id uuid NOT NULL,
          question_version_id uuid NOT NULL,
          UNIQUE (school_id, attempt_id, id),
          UNIQUE (school_id, attempt_id, id, question_version_id),
          FOREIGN KEY (school_id, attempt_id, exam_id)
            REFERENCES exam_attempts (school_id, id, exam_id),
          FOREIGN KEY (school_id, question_version_id)
            REFERENCES exam_question_versions (school_id, id)
        );

        CREATE TEMP TABLE student_answers (
          id uuid PRIMARY KEY,
          school_id uuid NOT NULL,
          attempt_id uuid NOT NULL,
          attempt_question_id uuid NOT NULL,
          question_version_id uuid NOT NULL,
          selected_option_id uuid NOT NULL,
          UNIQUE (school_id, attempt_id, attempt_question_id),
          FOREIGN KEY (
            school_id, attempt_id, attempt_question_id, question_version_id
          ) REFERENCES exam_attempt_questions (
            school_id, attempt_id, id, question_version_id
          ),
          FOREIGN KEY (school_id, question_version_id, selected_option_id)
            REFERENCES exam_question_version_options (
              school_id, question_version_id, id
            )
        );

        CREATE FUNCTION pg_temp.reject_published_version_mutation()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF OLD.published THEN
            RAISE EXCEPTION 'published question versions are immutable';
          END IF;
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END;
        $$;

        CREATE TRIGGER immutable_published_version
        BEFORE UPDATE OR DELETE ON exam_question_versions
        FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_published_version_mutation();

        CREATE FUNCTION pg_temp.reject_published_option_mutation()
        RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE
          version_is_published boolean;
          version_key uuid;
        BEGIN
          IF TG_OP <> 'INSERT' THEN
            SELECT published INTO version_is_published
            FROM exam_question_versions
            WHERE id = OLD.question_version_id;
            IF version_is_published THEN
              RAISE EXCEPTION 'options of published question versions are immutable';
            END IF;
          END IF;

          IF TG_OP <> 'DELETE' THEN
            SELECT published INTO version_is_published
            FROM exam_question_versions
            WHERE id = NEW.question_version_id;
            IF version_is_published THEN
              RAISE EXCEPTION 'options of published question versions are immutable';
            END IF;
          END IF;
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END;
        $$;

        CREATE TRIGGER immutable_published_options
        BEFORE INSERT OR UPDATE OR DELETE ON exam_question_version_options
        FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_published_option_mutation();

        INSERT INTO teacher_assignments VALUES (
          '10000000-0000-4000-8000-000000000001',
          '20000000-0000-4000-8000-000000000001',
          '30000000-0000-4000-8000-000000000001',
          '40000000-0000-4000-8000-000000000001'
        );

        INSERT INTO exams VALUES (
          '50000000-0000-4000-8000-000000000001',
          '20000000-0000-4000-8000-000000000001',
          '30000000-0000-4000-8000-000000000001',
          '40000000-0000-4000-8000-000000000001',
          '10000000-0000-4000-8000-000000000001'
        );

        INSERT INTO student_enrollments VALUES
          (
            '60000000-0000-4000-8000-000000000001',
            '20000000-0000-4000-8000-000000000001',
            '30000000-0000-4000-8000-000000000001',
            '40000000-0000-4000-8000-000000000001',
            '70000000-0000-4000-8000-000000000001',
            'active'
          ),
          (
            '60000000-0000-4000-8000-000000000002',
            '20000000-0000-4000-8000-000000000001',
            '30000000-0000-4000-8000-000000000001',
            '40000000-0000-4000-8000-000000000002',
            '70000000-0000-4000-8000-000000000001',
            'active'
          );

        INSERT INTO exam_attempts VALUES (
          '80000000-0000-4000-8000-000000000001',
          '20000000-0000-4000-8000-000000000001',
          '50000000-0000-4000-8000-000000000001',
          '30000000-0000-4000-8000-000000000001',
          '40000000-0000-4000-8000-000000000001',
          '70000000-0000-4000-8000-000000000001',
          '60000000-0000-4000-8000-000000000001'
        );

        INSERT INTO exam_questions VALUES
          (
            '90000000-0000-4000-8000-000000000001',
            '20000000-0000-4000-8000-000000000001',
            '50000000-0000-4000-8000-000000000001'
          ),
          (
            '90000000-0000-4000-8000-000000000002',
            '20000000-0000-4000-8000-000000000001',
            '50000000-0000-4000-8000-000000000001'
          );

        INSERT INTO exam_question_versions VALUES
          (
            'a0000000-0000-4000-8000-000000000001',
            '20000000-0000-4000-8000-000000000001',
            '50000000-0000-4000-8000-000000000001',
            '90000000-0000-4000-8000-000000000001',
            false,
            'Published prompt'
          ),
          (
            'a0000000-0000-4000-8000-000000000002',
            '20000000-0000-4000-8000-000000000001',
            '50000000-0000-4000-8000-000000000001',
            '90000000-0000-4000-8000-000000000002',
            false,
            'Another published prompt'
          );

        INSERT INTO exam_question_version_options VALUES
          (
            'b0000000-0000-4000-8000-000000000001',
            '20000000-0000-4000-8000-000000000001',
            'a0000000-0000-4000-8000-000000000001',
            'Correct',
            true
          ),
          (
            'b0000000-0000-4000-8000-000000000002',
            '20000000-0000-4000-8000-000000000001',
            'a0000000-0000-4000-8000-000000000002',
            'Other question option',
            true
          );

        UPDATE exam_question_versions
        SET published = true
        WHERE id IN (
          'a0000000-0000-4000-8000-000000000001',
          'a0000000-0000-4000-8000-000000000002'
        );

        INSERT INTO exam_attempt_questions VALUES (
          'c0000000-0000-4000-8000-000000000001',
          '20000000-0000-4000-8000-000000000001',
          '80000000-0000-4000-8000-000000000001',
          '50000000-0000-4000-8000-000000000001',
          'a0000000-0000-4000-8000-000000000001'
        );
      `);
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

    it("accepts an answer bound to the exact attempt question and version option", async () => {
      const rows = await getClient()`
        INSERT INTO student_answers (
          id, school_id, attempt_id, attempt_question_id,
          question_version_id, selected_option_id
        ) VALUES (
          'd0000000-0000-4000-8000-000000000001',
          '20000000-0000-4000-8000-000000000001',
          '80000000-0000-4000-8000-000000000001',
          'c0000000-0000-4000-8000-000000000001',
          'a0000000-0000-4000-8000-000000000001',
          'b0000000-0000-4000-8000-000000000001'
        )
        RETURNING id
      `;

      expect(rows).toHaveLength(1);
    });

    it("rejects an attempt whose enrollment belongs to another classroom", async () => {
      await expect(
        getClient().begin(
          (transaction) =>
            transaction`
            INSERT INTO exam_attempts (
              id, school_id, exam_id, academic_year_id, classroom_id,
              student_member_id, enrollment_id
            ) VALUES (
              '80000000-0000-4000-8000-000000000002',
              '20000000-0000-4000-8000-000000000001',
              '50000000-0000-4000-8000-000000000001',
              '30000000-0000-4000-8000-000000000001',
              '40000000-0000-4000-8000-000000000001',
              '70000000-0000-4000-8000-000000000001',
              '60000000-0000-4000-8000-000000000002'
            )
          `,
        ),
      ).rejects.toThrow();
    });

    it("rejects an answer version that differs from the version presented in the attempt", async () => {
      await expect(
        getClient().begin(
          (transaction) =>
            transaction`
              INSERT INTO student_answers (
                id, school_id, attempt_id, attempt_question_id,
                question_version_id, selected_option_id
              ) VALUES (
                'd0000000-0000-4000-8000-000000000005',
                '20000000-0000-4000-8000-000000000001',
                '80000000-0000-4000-8000-000000000001',
                'c0000000-0000-4000-8000-000000000001',
                'a0000000-0000-4000-8000-000000000002',
                'b0000000-0000-4000-8000-000000000002'
              )
            `,
        ),
      ).rejects.toThrow();
    });

    it("rejects an answer that crosses the school boundary", async () => {
      await expect(
        getClient().begin(
          (transaction) =>
            transaction`
              INSERT INTO student_answers (
                id, school_id, attempt_id, attempt_question_id,
                question_version_id, selected_option_id
              ) VALUES (
                'd0000000-0000-4000-8000-000000000006',
                'f0000000-0000-4000-8000-000000000001',
                '80000000-0000-4000-8000-000000000001',
                'c0000000-0000-4000-8000-000000000001',
                'a0000000-0000-4000-8000-000000000001',
                'b0000000-0000-4000-8000-000000000001'
              )
            `,
        ),
      ).rejects.toThrow();
    });

    it("rejects an answer option from a different question version", async () => {
      await expect(
        getClient().begin(
          (transaction) =>
            transaction`
            INSERT INTO student_answers (
              id, school_id, attempt_id, attempt_question_id,
              question_version_id, selected_option_id
            ) VALUES (
              'd0000000-0000-4000-8000-000000000002',
              '20000000-0000-4000-8000-000000000001',
              '80000000-0000-4000-8000-000000000001',
              'c0000000-0000-4000-8000-000000000001',
              'a0000000-0000-4000-8000-000000000001',
              'b0000000-0000-4000-8000-000000000002'
            )
          `,
        ),
      ).rejects.toThrow();
    });

    it("rejects duplicate answers for the same attempt question", async () => {
      // Clear the acceptance-test row so this test controls the first insert.
      await getClient()`
        DELETE FROM student_answers
        WHERE id = 'd0000000-0000-4000-8000-000000000001'
      `;
      await getClient()`
        INSERT INTO student_answers (
          id, school_id, attempt_id, attempt_question_id,
          question_version_id, selected_option_id
        ) VALUES (
          'd0000000-0000-4000-8000-000000000003',
          '20000000-0000-4000-8000-000000000001',
          '80000000-0000-4000-8000-000000000001',
          'c0000000-0000-4000-8000-000000000001',
          'a0000000-0000-4000-8000-000000000001',
          'b0000000-0000-4000-8000-000000000001'
        )
      `;

      await expect(
        getClient().begin(
          (transaction) =>
            transaction`
            INSERT INTO student_answers (
              id, school_id, attempt_id, attempt_question_id,
              question_version_id, selected_option_id
            ) VALUES (
              'd0000000-0000-4000-8000-000000000004',
              '20000000-0000-4000-8000-000000000001',
              '80000000-0000-4000-8000-000000000001',
              'c0000000-0000-4000-8000-000000000001',
              'a0000000-0000-4000-8000-000000000001',
              'b0000000-0000-4000-8000-000000000001'
            )
          `,
        ),
      ).rejects.toThrow();
    });

    it("prevents mutation of published question versions and their options", async () => {
      await expect(
        getClient()`
          UPDATE exam_question_versions
          SET prompt = 'Changed published prompt'
          WHERE id = 'a0000000-0000-4000-8000-000000000001'
        `,
      ).rejects.toThrow(/immutable/);

      await expect(
        getClient()`
          UPDATE exam_question_version_options
          SET option_text = 'Changed published option'
          WHERE id = 'b0000000-0000-4000-8000-000000000001'
        `,
      ).rejects.toThrow(/immutable/);
    });
  },
);
