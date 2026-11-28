ALTER TABLE "users" DROP COLUMN IF EXISTS "must_change_password";--> statement-breakpoint
ALTER TABLE "matches" ALTER COLUMN "scheduled_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "avatar_key" varchar(300);
