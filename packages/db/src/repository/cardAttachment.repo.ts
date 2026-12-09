import { and, count, eq, isNull } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import { cardAttachments, cards } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import type { DbTransaction } from "./position";

export const coverColumns = {
  publicId: true,
  contentType: true,
  originalFilename: true,
  deletedAt: true,
} as const;

export function activeCover<T extends { deletedAt: Date | null }>(
  attachment: T | null,
) {
  if (!attachment || attachment.deletedAt) return null;
  const { deletedAt: _deletedAt, ...cover } = attachment;
  return cover;
}

export const lockCardCover = async (tx: DbTransaction, cardId: number) => {
  const [card] = await tx
    .select({ coverAttachmentId: cards.coverAttachmentId })
    .from(cards)
    .where(and(eq(cards.id, cardId), isNull(cards.deletedAt)))
    .for("update");
  return card;
};

export const updateCardCover = (
  tx: DbTransaction,
  cardId: number,
  attachmentId: number | null,
) =>
  tx
    .update(cards)
    .set({ coverAttachmentId: attachmentId })
    .where(and(eq(cards.id, cardId), isNull(cards.deletedAt)));

export const getActiveByCardAndPublicId = (
  db: dbClient | DbTransaction,
  cardId: number,
  publicId: string,
) =>
  db.query.cardAttachments.findFirst({
    where: and(
      eq(cardAttachments.cardId, cardId),
      eq(cardAttachments.publicId, publicId),
      isNull(cardAttachments.deletedAt),
    ),
  });

export const getCount = async (db: dbClient) => {
  const result = await db
    .select({ count: count() })
    .from(cardAttachments)
    .where(isNull(cardAttachments.deletedAt));

  return result[0]?.count ?? 0;
};

export const create = async (
  db: dbClient | DbTransaction,
  attachmentInput: {
    cardId: number;
    filename: string;
    originalFilename: string;
    contentType: string;
    size: number;
    s3Key: string;
    createdBy: string;
  },
) => {
  const [result] = await db
    .insert(cardAttachments)
    .values({
      publicId: generateUID(),
      cardId: attachmentInput.cardId,
      filename: attachmentInput.filename,
      originalFilename: attachmentInput.originalFilename,
      contentType: attachmentInput.contentType,
      size: attachmentInput.size,
      s3Key: attachmentInput.s3Key,
      createdBy: attachmentInput.createdBy,
    })
    .returning({
      id: cardAttachments.id,
      publicId: cardAttachments.publicId,
      filename: cardAttachments.filename,
      originalFilename: cardAttachments.originalFilename,
      contentType: cardAttachments.contentType,
      size: cardAttachments.size,
      s3Key: cardAttachments.s3Key,
      createdBy: cardAttachments.createdBy,
      createdAt: cardAttachments.createdAt,
    });

  return result;
};

export const getByPublicId = (db: dbClient, publicId: string) => {
  return db.query.cardAttachments.findFirst({
    where: eq(cardAttachments.publicId, publicId),
    with: {
      card: {
        columns: {
          id: true,
          publicId: true,
        },
        with: {
          list: {
            columns: {
              id: true,
            },
            with: {
              board: {
                columns: {
                  id: true,
                  workspaceId: true,
                  type: true,
                },
              },
            },
          },
        },
      },
    },
  });
};

export const getAllByCardId = (db: dbClient, cardId: number) => {
  return db.query.cardAttachments.findMany({
    where: and(
      eq(cardAttachments.cardId, cardId),
      isNull(cardAttachments.deletedAt),
    ),
    orderBy: (attachments, { desc }) => [desc(attachments.createdAt)],
  });
};

export const softDelete = async (
  db: dbClient,
  args: {
    attachmentId: number;
    cardId: number;
    deletedAt: Date;
  },
) =>
  db.transaction(async (tx) => {
    const card = await lockCardCover(tx, args.cardId);
    if (card?.coverAttachmentId === args.attachmentId) {
      await updateCardCover(tx, args.cardId, null);
    }

    const [result] = await tx
      .update(cardAttachments)
      .set({ deletedAt: args.deletedAt })
      .where(
        and(
          eq(cardAttachments.id, args.attachmentId),
          isNull(cardAttachments.deletedAt),
        ),
      )
      .returning({ id: cardAttachments.id });

    return result;
  });
