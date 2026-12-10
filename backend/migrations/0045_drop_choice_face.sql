-- The choice face is gone: a question is shown and answered as text, so the stored options are
-- dead weight that the reader no longer has a shape for.
--
-- A row that only ever named options keeps its accepted answers — those were derived from the
-- correct options in 0044, and they are what the desk judged by — so only `options` and
-- `correctSet` go. Anything already carrying `acceptedAnswers` is left with exactly that.
UPDATE "question_bank"
   SET "payload" = "payload" - 'options' - 'correctSet'
 WHERE "payload" ? 'options' OR "payload" ? 'correctSet';--> statement-breakpoint

-- A match snapshot is a second copy of the same payloads, and a stale `options` there would be
-- read on every open of that match.
UPDATE "matches"
   SET "questions" = (
           SELECT jsonb_agg(
                      CASE
                          WHEN question -> 'payload' ? 'options'
                               OR question -> 'payload' ? 'correctSet'
                              THEN jsonb_set(question, '{payload}',
                                           (question -> 'payload') - 'options' - 'correctSet')
                          ELSE question
                      END)
             FROM jsonb_array_elements("questions") AS question
       )
 WHERE "questions" @> '[{"payload": {"options": []}}]'
    OR "questions" @> '[{"payload": {"correctSet": []}}]';
