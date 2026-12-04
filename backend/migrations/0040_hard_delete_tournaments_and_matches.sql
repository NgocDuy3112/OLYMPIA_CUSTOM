-- Tournaments and matches are deleted, not hidden. `deleted_at` was the last place a
-- delete parked a row: the app can no longer read it back, so the column only ever held
-- rows nobody could reach (and the FK "NO ACTION" edges below turned a hard delete into a
-- constraint error instead of a delete).
--
-- Every row that describes a match belongs to it, so it goes with it: answers, the event
-- log, results, per-question stats, score adjustments and the assembly history. Standings
-- belong to the tournament the same way.
ALTER TABLE "answers" DROP CONSTRAINT IF EXISTS "answers_match_id_matches_id_fk";--> statement-breakpoint
ALTER TABLE "answers" ADD CONSTRAINT "answers_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_events" DROP CONSTRAINT IF EXISTS "match_events_match_id_matches_id_fk";--> statement-breakpoint
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_results" DROP CONSTRAINT IF EXISTS "match_results_match_id_matches_id_fk";--> statement-breakpoint
ALTER TABLE "match_results" ADD CONSTRAINT "match_results_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_stats" DROP CONSTRAINT IF EXISTS "match_stats_match_id_matches_id_fk";--> statement-breakpoint
ALTER TABLE "match_stats" ADD CONSTRAINT "match_stats_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_adjustments" DROP CONSTRAINT IF EXISTS "score_adjustments_match_id_matches_id_fk";--> statement-breakpoint
ALTER TABLE "score_adjustments" ADD CONSTRAINT "score_adjustments_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_assembly_events" DROP CONSTRAINT IF EXISTS "match_assembly_events_match_id_matches_id_fk";--> statement-breakpoint
ALTER TABLE "match_assembly_events" ADD CONSTRAINT "match_assembly_events_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_standings" DROP CONSTRAINT IF EXISTS "tournament_standings_tournament_id_tournaments_id_fk";--> statement-breakpoint
ALTER TABLE "tournament_standings" ADD CONSTRAINT "tournament_standings_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- The remaining partial unique index carried `deleted_at IS NULL` in its predicate;
-- rebuild it without the column it names before that column disappears. (The join-code
-- index went with its column back in 0008.)
DROP INDEX IF EXISTS "matches_stage_slot_unique";--> statement-breakpoint
ALTER TABLE "matches" DROP COLUMN IF EXISTS "deleted_at";--> statement-breakpoint
ALTER TABLE "tournaments" DROP COLUMN IF EXISTS "deleted_at";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "matches_stage_slot_unique" ON "matches" USING btree ("tournament_id","stage_id","slot") WHERE slot IS NOT NULL;--> statement-breakpoint
