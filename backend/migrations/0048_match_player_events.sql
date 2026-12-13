-- What a contestant's browser did during a match: the draft they were typing, when the window
-- lost focus or the tab was hidden, which buttons they pressed, when the live socket came and
-- went. `answers` keeps the answer that counted and `audit_events` keeps one line per question
-- (first text + attempt count); neither can answer "what did they type and delete before they
-- sent it", which is exactly what a dispute turns on.
--
-- Append-only. `client_at` is what the browser claims, `at` is when the server received it, so a
-- clock that drifts or a tab that sleeps cannot rewrite history. Rows are pruned by the same
-- sweep that prunes audit events.
CREATE TABLE IF NOT EXISTS "match_player_events" (
  "seq" bigserial PRIMARY KEY,
  "match_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "round_id" text,
  "question_id" uuid,
  "kind" text NOT NULL,
  "payload" jsonb,
  "client_at" timestamp with time zone,
  "at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "match_player_events_kind_check" CHECK ("kind" IN (
    'draft', 'submit', 'focus', 'blur', 'visibility', 'click', 'ws_open', 'ws_close'
  ))
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "match_player_events_match_at_idx" ON "match_player_events" ("match_id", "at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "match_player_events_match_user_at_idx" ON "match_player_events" ("match_id", "user_id", "at" DESC);--> statement-breakpoint
ALTER TABLE "match_player_events" DROP CONSTRAINT IF EXISTS "match_player_events_match_id_matches_id_fk";--> statement-breakpoint
ALTER TABLE "match_player_events" ADD CONSTRAINT "match_player_events_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;
