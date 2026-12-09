CREATE TABLE "card_comment_attachment" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"commentId" bigint NOT NULL,
	"filename" varchar(255) NOT NULL,
	"contentType" varchar(100) NOT NULL,
	"size" bigint NOT NULL,
	"s3Key" varchar(500) NOT NULL,
	CONSTRAINT "card_comment_attachment_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "card_comment_attachment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "card_comment_attachment" ADD CONSTRAINT "card_comment_attachment_commentId_card_comments_id_fk" FOREIGN KEY ("commentId") REFERENCES "public"."card_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_comment_attachment_comment_idx" ON "card_comment_attachment" USING btree ("commentId");