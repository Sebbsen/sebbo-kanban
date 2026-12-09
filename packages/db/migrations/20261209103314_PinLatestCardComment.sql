ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.comment.pin-latest.enabled' BEFORE 'card.updated.checklist.added';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.comment.pin-latest.disabled' BEFORE 'card.updated.checklist.added';--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "pinLatest" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "card_comments_latest_idx" ON "card_comments" USING btree ("cardId","createdAt","id") WHERE "card_comments"."deletedAt" is null;