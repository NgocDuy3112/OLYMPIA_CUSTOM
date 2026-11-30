-- rules.md §7.4: powers are counted per TURN, not per match — every turn a player holds
-- one STAR and one ASSIGN. The old key ("one per match per player per power") made the
-- second turn's declaration a duplicate-key 500 instead of a recorded event.
DROP INDEX IF EXISTS "match_events_power_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "match_events_power_unique" ON "match_events" USING btree ("match_id","question_id","user_id",(payload->>'power')) WHERE kind = 'POWER';
