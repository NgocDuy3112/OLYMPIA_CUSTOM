-- The room-code claim flow is gone: the portal stopped minting codes and the player app
-- stopped asking for one (a seat is assigned), so nothing reads or writes these tables.
DROP TABLE IF EXISTS "match_codes";--> statement-breakpoint
DROP TABLE IF EXISTS "claim_attempts";
