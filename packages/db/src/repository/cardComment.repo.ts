import { and, asc, count, desc, eq, isNull } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import { commentAttachments, comments } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import type { DbTransaction } from "./position";

export const commentAttachmentSelection = {
  columns: { publicId: true, filename: true, contentType: true, size: true },
  orderBy: asc(commentAttachments.id),
} as const;

export const pinnedCommentSelection = {
  columns: {
    publicId: true,
    cardId: true,
    comment: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,
  },
  with: {
    createdBy: { columns: { id: true, name: true, image: true } },
    attachments: commentAttachmentSelection,
  },
} as const;

export const getLatestByCardId = (db: dbClient, cardId: number) =>
  db.query.comments.findFirst({
    ...pinnedCommentSelection,
    where: and(eq(comments.cardId, cardId), isNull(comments.deletedAt)),
    orderBy: [desc(comments.createdAt), desc(comments.id)],
  });

export const getCount = async (db: dbClient) => {
  const result = await db
    .select({ count: count() })
    .from(comments)
    .where(isNull(comments.deletedAt));

  return result[0]?.count ?? 0;
};

export const create = async (
  db: dbClient | DbTransaction,
  commentInput: {
    cardId: number;
    comment: string;
    createdBy: string;
  },
) => {
  const [result] = await db
    .insert(comments)
    .values({
      publicId: generateUID(),
      comment: commentInput.comment,
      createdBy: commentInput.createdBy,
      cardId: commentInput.cardId,
    })
    .returning({
      id: comments.id,
      publicId: comments.publicId,
      comment: comments.comment,
      createdBy: comments.createdBy,
      createdAt: comments.createdAt,
    });

  return result;
};

export const getByPublicId = (db: dbClient, publicId: string) => {
  return db.query.comments.findFirst({
    columns: {
      id: true,
      publicId: true,
      comment: true,
      createdBy: true,
      cardId: true,
      createdAt: true,
      updatedAt: true,
    },
    where: and(eq(comments.publicId, publicId), isNull(comments.deletedAt)),
    with: { attachments: commentAttachmentSelection },
  });
};

export const lockActiveComment = async (
  tx: DbTransaction,
  cardId: number,
  publicId: string,
) => {
  const [comment] = await tx
    .select({ id: comments.id })
    .from(comments)
    .where(
      and(
        eq(comments.cardId, cardId),
        eq(comments.publicId, publicId),
        isNull(comments.deletedAt),
      ),
    )
    .for("update");
  return comment;
};

export const addAttachments = (
  tx: DbTransaction,
  commentId: number,
  attachments: Omit<
    typeof commentAttachments.$inferInsert,
    "id" | "commentId"
  >[],
) =>
  tx
    .insert(commentAttachments)
    .values(attachments.map((attachment) => ({ ...attachment, commentId })));

export const getAttachment = (
  db: dbClient,
  cardId: number,
  commentPublicId: string,
  attachmentPublicId: string,
) =>
  db
    .select({
      filename: commentAttachments.filename,
      contentType: commentAttachments.contentType,
      size: commentAttachments.size,
      s3Key: commentAttachments.s3Key,
    })
    .from(commentAttachments)
    .innerJoin(comments, eq(commentAttachments.commentId, comments.id))
    .where(
      and(
        eq(comments.cardId, cardId),
        eq(comments.publicId, commentPublicId),
        isNull(comments.deletedAt),
        eq(commentAttachments.publicId, attachmentPublicId),
      ),
    )
    .then(([attachment]) => attachment);

export const getAttachmentKeys = (db: DbTransaction, commentId: number) =>
  db
    .select({ s3Key: commentAttachments.s3Key })
    .from(commentAttachments)
    .where(eq(commentAttachments.commentId, commentId));

export const update = async (
  db: dbClient,
  commentInput: {
    id: number;
    comment: string;
  },
) => {
  const [result] = await db
    .update(comments)
    .set({
      comment: commentInput.comment,
      updatedAt: new Date(),
    })
    .where(eq(comments.id, commentInput.id))
    .returning({
      id: comments.id,
      publicId: comments.publicId,
      comment: comments.comment,
    });

  return result;
};

export const softDelete = async (
  db: dbClient | DbTransaction,
  args: {
    commentId: number;
    deletedAt: Date;
    deletedBy: string;
  },
) => {
  const [result] = await db
    .update(comments)
    .set({ deletedAt: args.deletedAt, deletedBy: args.deletedBy })
    .where(and(eq(comments.id, args.commentId), isNull(comments.deletedAt)))
    .returning({ id: comments.id });

  return result;
};
