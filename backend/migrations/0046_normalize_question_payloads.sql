-- 0044 and 0045 rewrote the payloads they recognised. This closes the set: any row or match
-- snapshot still holding a shape the reader no longer knows — options with no accepted answers,
-- an empty object, an old bridge key — now lands on exactly one of the two payloads that exist,
-- so the reader never has to guess again.
--
-- Order inside each CASE: a keyword keeps its code, a text row keeps its accepted answers, and
-- a row that only ever named options takes them from the correct options' own text — the same
-- derivation 0044 used, applied to the rows it could not see (kind was already TEXT, or the
-- payload was empty, or it still carried a bridge key).
UPDATE "question_bank"
   SET "payload" = CASE
           WHEN "payload" ? 'code'
               THEN ("payload" - 'options' - 'correctSet' - 'type' - 'bucket' - 'answer')
           WHEN "payload" ? 'acceptedAnswers'
               THEN ("payload" - 'options' - 'correctSet' - 'type' - 'bucket' - 'answer')
           WHEN jsonb_typeof("payload" -> 'options') = 'array' AND "payload" ? 'correctSet'
               THEN ("payload" - 'options' - 'correctSet' - 'type' - 'bucket' - 'answer')
                    || jsonb_build_object('acceptedAnswers', COALESCE((
                           SELECT jsonb_agg(option ->> 'text')
                             FROM jsonb_array_elements("payload" -> 'options') AS option
                            WHERE option ->> 'id' IN (
                                SELECT jsonb_array_elements_text("payload" -> 'correctSet'))), '[]'::jsonb))
           ELSE ("payload" - 'options' - 'correctSet' - 'type' - 'bucket' - 'answer')
                || '{"acceptedAnswers": []}'::jsonb
       END
 WHERE "payload" ? 'options'
    OR "payload" ? 'correctSet'
    OR "payload" ? 'type'
    OR "payload" ? 'bucket'
    OR (NOT ("payload" ? 'code') AND NOT ("payload" ? 'acceptedAnswers'));--> statement-breakpoint

UPDATE "matches"
   SET "questions" = (
           SELECT jsonb_agg(
                      CASE
                          WHEN question -> 'payload' ? 'options'
                               OR question -> 'payload' ? 'correctSet'
                               OR question -> 'payload' ? 'type'
                               OR question -> 'payload' ? 'bucket'
                               OR (NOT (question -> 'payload' ? 'code')
                                   AND NOT (question -> 'payload' ? 'acceptedAnswers'))
                              THEN jsonb_set(question, '{payload}',
                                       CASE
                                           WHEN question -> 'payload' ? 'code'
                                               THEN (question -> 'payload') - 'options' - 'correctSet' - 'type' - 'bucket' - 'answer'
                                           WHEN question -> 'payload' ? 'acceptedAnswers'
                                               THEN (question -> 'payload') - 'options' - 'correctSet' - 'type' - 'bucket' - 'answer'
                                           WHEN jsonb_typeof(question -> 'payload' -> 'options') = 'array'
                                                AND question -> 'payload' ? 'correctSet'
                                               THEN ((question -> 'payload') - 'options' - 'correctSet' - 'type' - 'bucket' - 'answer')
                                                    || jsonb_build_object('acceptedAnswers', COALESCE((
                                                           SELECT jsonb_agg(option ->> 'text')
                                                             FROM jsonb_array_elements(question -> 'payload' -> 'options') AS option
                                                            WHERE option ->> 'id' IN (
                                                                SELECT jsonb_array_elements_text(
                                                                    question -> 'payload' -> 'correctSet'))), '[]'::jsonb))
                                           ELSE ((question -> 'payload') - 'options' - 'correctSet' - 'type' - 'bucket' - 'answer')
                                                || '{"acceptedAnswers": []}'::jsonb
                                       END)
                          ELSE question
                      END)
             FROM jsonb_array_elements("questions") AS question
       )
 WHERE "questions" @> '[{"payload": {}}]';
