-- ARCHIVED is gone: deleting a question now removes the row instead of parking it in a
-- read-only bin. Rows that still sit in the bin come back as drafts so an operator can
-- delete them (or re-publish them) explicitly.
UPDATE "question_bank" SET "status" = 'DRAFT' WHERE "status" = 'ARCHIVED';--> statement-breakpoint
ALTER TABLE "question_bank" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "question_bank" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."question_status";--> statement-breakpoint
CREATE TYPE "public"."question_status" AS ENUM('DRAFT', 'PUBLISHED');--> statement-breakpoint
ALTER TABLE "question_bank" ALTER COLUMN "status" SET DATA TYPE "public"."question_status" USING "status"::"public"."question_status";--> statement-breakpoint
ALTER TABLE "question_bank" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
