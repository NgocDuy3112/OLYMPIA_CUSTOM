-- Chỉ định đối kháng (ASSIGN) is gone from Về đích Riêng: no power declares it, no
-- window is a pair, and no rule pays a duel. Historical rows are rewritten so nothing
-- still parses the removed enum member (`power`, `AnswerEligibility.Pair`).

-- The POWER events the removed power wrote: gone with the feature. The target it
-- named goes with them (STAR events never carried one, but drop it regardless).
DELETE FROM "match_events" WHERE "kind" = 'POWER' AND "payload" ->> 'power' = 'ASSIGN';--> statement-breakpoint
UPDATE "match_events" SET "payload" = "payload" - 'targetId'
 WHERE "kind" = 'POWER' AND "payload" ? 'targetId';--> statement-breakpoint

-- match_stats rows that recorded the power lose it, then the enum type shrinks to
-- the one value EF still maps (`PowerKind.STAR`).
UPDATE "match_stats" SET "power" = NULL WHERE "power" = 'ASSIGN';--> statement-breakpoint
ALTER TABLE "match_stats" ALTER COLUMN "power" TYPE text;--> statement-breakpoint
DROP TYPE "public"."power";--> statement-breakpoint
CREATE TYPE "public"."power" AS ENUM('STAR');--> statement-breakpoint
ALTER TABLE "match_stats" ALTER COLUMN "power" TYPE "public"."power" USING ("power")::"public"."power";

-- Scrubs one ve-dich round state: no ASSIGN in any power set, none staged, none on
-- the open question, and a pair window becomes a buzz window opened to everyone but
-- the answerer (the only pair window the engine could ever have written).
CREATE FUNCTION pg_temp.aoc_scrub_ve_dich(s jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
    result jsonb := s;
    players jsonb := '[]'::jsonb;
    p jsonb;
    powers jsonb;
    open jsonb;
    win jsonb;
BEGIN
    IF result IS NULL OR jsonb_typeof(result) <> 'object' THEN
        RETURN result;
    END IF;

    IF jsonb_typeof(result -> 'players') = 'array' THEN
        FOR p IN SELECT value FROM jsonb_array_elements(result -> 'players') LOOP
            IF jsonb_typeof(p -> 'powers') = 'object' THEN
                powers := p -> 'powers';
                IF jsonb_typeof(powers -> 'available') = 'array' THEN
                    powers := jsonb_set(powers, '{available}',
                        (SELECT COALESCE(jsonb_agg(v), '[]'::jsonb)
                           FROM jsonb_array_elements(powers -> 'available') v
                          WHERE v <> '"ASSIGN"'::jsonb));
                END IF;
                IF jsonb_typeof(powers -> 'staged') = 'object'
                   AND powers -> 'staged' ->> 'power' = 'ASSIGN' THEN
                    powers := jsonb_set(powers, '{staged}', 'null'::jsonb);
                END IF;
                p := jsonb_set(p, '{powers}', powers);
            ELSIF jsonb_typeof(p -> 'powersLeft') = 'array' THEN
                -- Legacy rows listed the set as an array of power names.
                p := jsonb_set(p, '{powersLeft}',
                    (SELECT COALESCE(jsonb_agg(v), '[]'::jsonb)
                       FROM jsonb_array_elements(p -> 'powersLeft') v
                      WHERE v <> '"ASSIGN"'::jsonb));
            END IF;
            players := players || jsonb_build_array(p);
        END LOOP;
        result := jsonb_set(result, '{players}', players);
    END IF;

    -- The staged power legacy rows kept beside the players.
    IF jsonb_typeof(result -> 'stagedPower') = 'object'
       AND result -> 'stagedPower' ->> 'power' = 'ASSIGN' THEN
        result := jsonb_set(result, '{stagedPower}', 'null'::jsonb);
    END IF;

    open := result -> 'open';
    IF jsonb_typeof(open) = 'object' THEN
        IF open ->> 'power' = 'ASSIGN' THEN
            open := jsonb_set(open, '{power}', 'null'::jsonb);
        END IF;
        open := open - 'assignedTo';

        win := open -> 'window';
        IF jsonb_typeof(win) = 'object' AND win ->> 'eligibility' = 'Pair' THEN
            win := win - 'pairA' - 'pairB';
            win := jsonb_set(win, '{eligibility}', '"Others"'::jsonb);
            IF open ->> 'answerer' IS NOT NULL THEN
                win := jsonb_set(win, '{turnPlayerId}', to_jsonb(open ->> 'answerer'));
            END IF;
            open := jsonb_set(open, '{window}', win);
        END IF;

        result := jsonb_set(result, '{open}', open);
    END IF;

    RETURN result;
END;
$fn$;--> statement-breakpoint

UPDATE "match_live" SET "state" = pg_temp.aoc_scrub_ve_dich("state")
 WHERE "round_id" = 've-dich';--> statement-breakpoint

UPDATE "match_live"
   SET "archive" = (
       SELECT jsonb_object_agg(key,
               CASE WHEN key = 've-dich' THEN pg_temp.aoc_scrub_ve_dich(value) ELSE value END)
         FROM jsonb_each("archive"))
 WHERE "archive" ? 've-dich';--> statement-breakpoint

DROP FUNCTION pg_temp.aoc_scrub_ve_dich(jsonb);
