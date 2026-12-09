import type { Readable } from "node:stream";
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";

import * as cardRepo from "@kan/db/repository/card.repo";
import * as cardActivityRepo from "@kan/db/repository/cardActivity.repo";
import * as cardAttachmentRepo from "@kan/db/repository/cardAttachment.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createLogger } from "@kan/logger";
import {
  assertBoardAccess,
  assertPermission,
} from "@kan/server/utils/permissions";
import {
  deleteObject,
  generateUID,
  generateUploadUrl,
  isCardCoverType,
  uploadObject,
} from "@kan/shared/utils";

import { assertFound } from "../../common/assert-found.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";

const log = createLogger("attachment");

const getBucket = () => process.env.NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME;

const sanitizeFilename = (filename: string) =>
  filename.replace(/[^a-zA-Z0-9._-]/g, "_").substring(0, 200);

@Injectable()
export class AttachmentService {
  private async assertCanEditCard(cardPublicId: string, userId: string) {
    const card = await assertFound(
      cardRepo.getWorkspaceAndCardIdByCardPublicId(db, cardPublicId),
      `Card with public ID ${cardPublicId} not found`,
    );

    await assertPermission(db, userId, card.workspaceId, "card:edit");
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    return card;
  }

  private async keyPrefix(card: { workspaceId: number }, cardPublicId: string) {
    const workspace = await assertFound(
      workspaceRepo.getById(db, card.workspaceId),
      `Workspace not found`,
    );
    return `${workspace.publicId}/${cardPublicId}/`;
  }

  private bucket() {
    const bucket = getBucket();
    if (!bucket)
      throw new InternalServerErrorException(
        `Attachments bucket not configured`,
      );
    return bucket;
  }

  async generateUploadUrl(input: {
    cardPublicId: string;
    filename: string;
    contentType: string;
    userId: string;
  }) {
    const card = await this.assertCanEditCard(input.cardPublicId, input.userId);
    const bucket = this.bucket();
    const key = `${await this.keyPrefix(card, input.cardPublicId)}${generateUID()}-${sanitizeFilename(input.filename)}`;

    const url = await generateUploadUrl(bucket, key, input.contentType, 3600);

    return { url, key };
  }

  async upload(input: {
    cardPublicId: string;
    body: Buffer | Readable;
    filename: string;
    contentType: string;
    size: number;
    userId: string;
  }) {
    const card = await this.assertCanEditCard(input.cardPublicId, input.userId);
    const bucket = this.bucket();
    const filename = sanitizeFilename(input.filename);
    const s3Key = `${await this.keyPrefix(card, input.cardPublicId)}${generateUID()}-${filename}`;

    await uploadObject(
      bucket,
      s3Key,
      input.body,
      input.contentType,
      input.size,
    );

    return this.saveAttachment(card, {
      cardPublicId: input.cardPublicId,
      s3Key,
      filename,
      originalFilename: input.filename,
      contentType: input.contentType,
      size: input.size,
      userId: input.userId,
    }).catch(async (error: unknown) => {
      await deleteObject(bucket, s3Key).catch((err: unknown) => {
        log.warn({ err, s3Key }, "Unable to remove the unsaved attachment");
      });
      throw error;
    });
  }

  async confirm(input: {
    cardPublicId: string;
    s3Key: string;
    filename: string;
    originalFilename: string;
    contentType: string;
    size: number;
    userId: string;
  }) {
    const card = await this.assertCanEditCard(input.cardPublicId, input.userId);

    if (!input.s3Key.startsWith(await this.keyPrefix(card, input.cardPublicId)))
      throw new BadRequestException("Invalid attachment key");

    return this.saveAttachment(card, input);
  }

  private async saveAttachment(
    card: { id: number; boardId: number },
    input: {
      cardPublicId: string;
      s3Key: string;
      filename: string;
      originalFilename: string;
      contentType: string;
      size: number;
      userId: string;
    },
  ) {
    const attachment = await db.transaction(async (tx) => {
      const attachment = await cardAttachmentRepo.create(tx, {
        cardId: card.id,
        filename: input.filename,
        originalFilename: input.originalFilename,
        contentType: input.contentType,
        size: input.size,
        s3Key: input.s3Key,
        createdBy: input.userId,
      });

      if (!attachment)
        throw new InternalServerErrorException("Failed to create attachment");

      await cardActivityRepo.create(tx, {
        type: "card.updated.attachment.added",
        cardId: card.id,
        attachmentId: attachment.id,
        toTitle: input.originalFilename,
        createdBy: input.userId,
      });
      return attachment;
    });

    publishBoardChange(card.boardId, input.cardPublicId);

    return {
      publicId: attachment.publicId,
      filename: attachment.filename,
      originalFilename: attachment.originalFilename,
      contentType: attachment.contentType,
      size: attachment.size,
      createdAt: attachment.createdAt.toISOString(),
    };
  }

  async setCover(input: {
    cardPublicId: string;
    attachmentPublicId: string | null;
    userId: string;
  }) {
    const card = await this.assertCanEditCard(input.cardPublicId, input.userId);

    const changed = await db.transaction(async (tx) => {
      const current = await assertFound(
        cardAttachmentRepo.lockCardCover(tx, card.id),
        "Card not found",
      );
      const attachment = input.attachmentPublicId
        ? await assertFound(
            cardAttachmentRepo.getActiveByCardAndPublicId(
              tx,
              card.id,
              input.attachmentPublicId,
            ),
            "Attachment not found on this card",
          )
        : null;

      if (attachment && !isCardCoverType(attachment.contentType)) {
        throw new BadRequestException("Choose a supported image or GIF");
      }

      const attachmentId = attachment?.id ?? null;
      if (current.coverAttachmentId === attachmentId) return false;

      await cardAttachmentRepo.updateCardCover(tx, card.id, attachmentId);
      await cardActivityRepo.create(tx, {
        type: "card.updated.cover",
        cardId: card.id,
        attachmentId: attachment?.id,
        toTitle: attachment?.originalFilename,
        createdBy: input.userId,
      });
      return true;
    });

    if (changed) publishBoardChange(card.boardId, input.cardPublicId);
  }

  async delete(input: { attachmentPublicId: string; userId: string }) {
    const attachment = await cardAttachmentRepo.getByPublicId(
      db,
      input.attachmentPublicId,
    );

    if (!attachment || attachment.deletedAt)
      throw new NotFoundException(
        `Attachment with public ID ${input.attachmentPublicId} not found`,
      );

    const board = attachment.card.list.board;
    await assertPermission(db, input.userId, board.workspaceId, "card:edit");
    await assertBoardAccess(db, input.userId, {
      id: board.id,
      workspaceId: board.workspaceId,
      type: board.type,
    });

    const bucket = getBucket();
    if (bucket) {
      try {
        await deleteObject(bucket, attachment.s3Key);
      } catch (error) {
        log.error(
          { err: error, s3Key: attachment.s3Key },
          "Failed to delete attachment from S3",
        );
      }
    }

    await cardAttachmentRepo.softDelete(db, {
      attachmentId: attachment.id,
      cardId: attachment.cardId,
      deletedAt: new Date(),
    });

    await cardActivityRepo.create(db, {
      type: "card.updated.attachment.removed",
      cardId: attachment.cardId,
      attachmentId: attachment.id,
      fromTitle: attachment.originalFilename,
      createdBy: input.userId,
    });

    publishBoardChange(board.id, attachment.card.publicId);

    return { success: true };
  }
}
