ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.comment.pinned' BEFORE 'card.updated.checklist.added';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.comment.unpinned' BEFORE 'card.updated.checklist.added';--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "pinnedCommentId" bigint;--> statement-breakpoint
ALTER TABLE "card" ADD CONSTRAINT "card_pinnedCommentId_card_comments_id_fk" FOREIGN KEY ("pinnedCommentId") REFERENCES "public"."card_comments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_pinned_comment_idx" ON "card" USING btree ("pinnedCommentId") WHERE "card"."pinnedCommentId" is not null;