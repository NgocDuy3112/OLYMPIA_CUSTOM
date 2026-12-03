-- Discord guild per tournament: which server the bot mutes/deafens the contestants in for
-- this tournament's matches. NULL falls back to the env default (DISCORD_GUILD_ID), so a
-- single-guild deployment keeps working without setting anything on the tournament.
ALTER TABLE "tournaments" ADD COLUMN "discord_guild_id" varchar(30);
