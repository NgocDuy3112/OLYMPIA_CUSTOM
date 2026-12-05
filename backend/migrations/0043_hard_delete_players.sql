-- A contestant can be erased, not just taken off a roster: the account row goes, and every
-- row that names it goes with it. Those edges were NO ACTION, which turned the delete into a
-- constraint error instead of a delete — the same trap 0040 cleared for tournaments and
-- matches. What a match already played stays untouched: its seat list is a jsonb snapshot,
-- and the service releases only the seats of matches that have not started.
ALTER TABLE "answers" DROP CONSTRAINT IF EXISTS "answers_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "answers" ADD CONSTRAINT "answers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_events" DROP CONSTRAINT IF EXISTS "match_events_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_stats" DROP CONSTRAINT IF EXISTS "match_stats_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "match_stats" ADD CONSTRAINT "match_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_adjustments" DROP CONSTRAINT IF EXISTS "score_adjustments_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "score_adjustments" ADD CONSTRAINT "score_adjustments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_standings" DROP CONSTRAINT IF EXISTS "tournament_standings_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "tournament_standings" ADD CONSTRAINT "tournament_standings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
