-- A question's `kind` says how it is judged, and CHOICE never earned a value of its own: the
-- bank already stores "accepted answers, plus optional options for the wall" as TEXT, the
-- author form only ever sends TEXT or KEYWORD, and the validation CHOICE passed is the same
-- one TEXT passes. So the value goes, and its rows become TEXT — they keep both their
-- accepted answers and their options.
-- A CHOICE row answered by an option id says nothing about what a typed answer would look
-- like, and TEXT requires accepted answers. Take them from the correct options' own text, so
-- the row is complete the moment it lands on the other side of the enum.
UPDATE "question_bank"
   SET "payload" = jsonb_set(
           "payload",
           '{acceptedAnswers}',
           COALESCE((
               SELECT jsonb_agg(option ->> 'text')
                 FROM jsonb_array_elements("payload" -> 'options') AS option
                WHERE option ->> 'id' IN (
                    SELECT jsonb_array_elements_text("payload" -> 'correctSet'))
           ), '[]'::jsonb))
 WHERE "kind" = 'CHOICE'
   AND "payload" ? 'options'
   AND "payload" ? 'correctSet'
   AND NOT ("payload" ? 'acceptedAnswers');--> statement-breakpoint
UPDATE "question_bank" SET "kind" = 'TEXT' WHERE "kind" = 'CHOICE';--> statement-breakpoint
ALTER TABLE "question_bank" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."question_kind";--> statement-breakpoint
CREATE TYPE "public"."question_kind" AS ENUM('TEXT', 'KEYWORD');--> statement-breakpoint
ALTER TABLE "question_bank" ALTER COLUMN "kind" SET DATA TYPE "public"."question_kind" USING "kind"::"public"."question_kind";--> statement-breakpoint

-- A match's round rules are jsonb and may still name the value the enum no longer has, which
-- would throw on read rather than at this migration. Drop it from every allowed-kinds list and
-- keep the rest in order; a list that held only CHOICE falls back to TEXT, which is the face
-- those rounds allow anyway.
UPDATE "matches"
   SET "round_configs" = (
           SELECT jsonb_object_agg(
                      round_key,
                      CASE
                          WHEN jsonb_typeof(round_value -> 'allowedKinds') = 'array'
                              THEN jsonb_set(
                                       round_value,
                                       '{allowedKinds}',
                                       COALESCE(
                                           (SELECT jsonb_agg(kind_value ORDER BY kind_ord)
                                              FROM jsonb_array_elements(round_value -> 'allowedKinds')
                                                   WITH ORDINALITY AS t(kind_value, kind_ord)
                                             WHERE kind_value <> '"CHOICE"'::jsonb),
                                           '["TEXT"]'::jsonb))
                          ELSE round_value
                      END)
             FROM jsonb_each("round_configs") AS pair(round_key, round_value)
       )
 WHERE "round_configs"::text LIKE '%"CHOICE"%';

-- A match snapshot is its own copy of the questions, taken when the match was assembled, and
-- the enum is read straight out of it — a `"kind": "CHOICE"` left there would throw on the
-- first read of that match rather than at this migration. Rewrite the snapshot the same way
-- the bank row was rewritten: kind becomes TEXT, and a line that only named options gains the
-- accepted answers those options imply.
UPDATE "matches"
   SET "questions" = (
           SELECT jsonb_agg(
                      CASE
                          WHEN question ->> 'kind' <> 'CHOICE' THEN question
                          WHEN NOT (question -> 'payload' ? 'acceptedAnswers')
                               AND question -> 'payload' ? 'correctSet'
                              THEN jsonb_set(
                                       jsonb_set(question, '{kind}', '"TEXT"'::jsonb),
                                       '{payload,acceptedAnswers}',
                                       COALESCE((
                                           SELECT jsonb_agg(option ->> 'text')
                                             FROM jsonb_array_elements(question -> 'payload' -> 'options') AS option
                                            WHERE option ->> 'id' IN (
                                                SELECT jsonb_array_elements_text(
                                                    question -> 'payload' -> 'correctSet'))
                                       ), '[]'::jsonb))
                          ELSE jsonb_set(question, '{kind}', '"TEXT"'::jsonb)
                      END)
             FROM jsonb_array_elements("questions") AS question
       )
 WHERE "questions" @> '[{"kind": "CHOICE"}]';
