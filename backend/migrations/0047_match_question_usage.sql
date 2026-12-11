-- Which questions were actually played in a match. "Assigned" was already knowable from
-- matches.questions, but nothing recorded the moment a question went on stage, so the only
-- trace of a played question was an answer or a pick event — a question opened and never
-- answered looked untouched.
--
-- The live writer now records every question that enters play, per round. Older matches cannot
-- be recovered exactly (the round state that named the opened question is gone once the match
-- ends), so they are backfilled from what did survive: an answer row, or a pick/buzz/power
-- event. Those rows are marked 'backfill' and the screen says so.
CREATE TABLE IF NOT EXISTS "match_question_usage" (
  "match_id" uuid NOT NULL,
  "question_id" uuid NOT NULL,
  "round_id" text NOT NULL,
  "source_id" uuid,
  "opened_at" timestamp with time zone DEFAULT now() NOT NULL,
  "source" text DEFAULT 'live' NOT NULL,
  CONSTRAINT "match_question_usage_match_id_question_id_pk" PRIMARY KEY ("match_id","question_id")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "match_question_usage_question_idx" ON "match_question_usage" ("question_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "match_question_usage_source_idx" ON "match_question_usage" ("source_id");--> statement-breakpoint
ALTER TABLE "match_question_usage" DROP CONSTRAINT IF EXISTS "match_question_usage_match_id_matches_id_fk";--> statement-breakpoint
ALTER TABLE "match_question_usage" ADD CONSTRAINT "match_question_usage_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
INSERT INTO "match_question_usage" ("match_id","question_id","round_id","source_id","opened_at","source")
SELECT a."match_id", a."question_id", COALESCE(q."round_id", ''), q."source_id",
       MIN(a."submitted_at"), 'backfill'
  FROM "answers" a
  LEFT JOIN LATERAL (
        SELECT (qq ->> 'roundId') AS "round_id", (qq ->> 'sourceId')::uuid AS "source_id"
          FROM jsonb_array_elements((SELECT m."questions" FROM "matches" m WHERE m."id" = a."match_id")) qq
         WHERE (qq ->> '_id')::uuid = a."question_id"
         LIMIT 1
  ) q ON true
 GROUP BY a."match_id", a."question_id", q."round_id", q."source_id"
ON CONFLICT ("match_id","question_id") DO NOTHING;--> statement-breakpoint
INSERT INTO "match_question_usage" ("match_id","question_id","round_id","source_id","opened_at","source")
SELECT e."match_id", e."question_id", COALESCE(e."round_id", ''), q."source_id", MIN(e."at"), 'backfill'
  FROM "match_events" e
  LEFT JOIN LATERAL (
        SELECT (qq ->> 'sourceId')::uuid AS "source_id"
          FROM jsonb_array_elements((SELECT m."questions" FROM "matches" m WHERE m."id" = e."match_id")) qq
         WHERE (qq ->> '_id')::uuid = e."question_id"
         LIMIT 1
  ) q ON true
 GROUP BY e."match_id", e."question_id", e."round_id", q."source_id"
ON CONFLICT ("match_id","question_id") DO NOTHING;
