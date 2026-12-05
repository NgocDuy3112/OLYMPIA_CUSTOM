-- What each contestant's own device says about its voice. Every live view reads it, so the
-- room (console, other players, the LED) sees one mic/deafen state instead of guessing from
-- the RTC room each screen happens to be in.
CREATE TABLE IF NOT EXISTS "match_voice" (
  "match_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "mic_on" boolean NOT NULL,
  "deafen" boolean NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "match_voice_match_id_user_id_pk" PRIMARY KEY ("match_id","user_id")
);--> statement-breakpoint
ALTER TABLE "match_voice" DROP CONSTRAINT IF EXISTS "match_voice_match_id_matches_id_fk";--> statement-breakpoint
ALTER TABLE "match_voice" ADD CONSTRAINT "match_voice_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_voice" DROP CONSTRAINT IF EXISTS "match_voice_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "match_voice" ADD CONSTRAINT "match_voice_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
