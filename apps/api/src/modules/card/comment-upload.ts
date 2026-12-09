import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from "@nestjs/common";
import type { Request } from "express";
import { Injectable } from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import { finalize } from "rxjs";

import { createLogger } from "@kan/logger";
import { isCardCoverType } from "@kan/shared/utils";

const log = createLogger("comment-upload");

export interface CommentUpload {
  originalname: string;
  mimetype: string;
  path: string;
  size: number;
}

export interface InlineCommentUpload {
  filename: string;
  contentType: string;
  body: Buffer;
  size: number;
}

export const commentFilesSchema = {
  type: "array",
  items: { type: "string", format: "binary" },
  minItems: 1,
};

export const CommentFilesInterceptor = FilesInterceptor("files", undefined, {
  dest: tmpdir(),
  limits: {
    fields: 1,
    fieldSize: 64 * 1024,
  },
});

@Injectable()
export class CommentFileCleanupInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context
      .switchToHttp()
      .getRequest<Request & { files?: CommentUpload[] }>();
    return next.handle().pipe(
      finalize(() => {
        for (const file of request.files ?? []) {
          if (!file.path) continue;
          void rm(file.path, { force: true }).catch((err: unknown) => {
            log.warn({ err }, "Unable to remove temporary comment upload");
          });
        }
      }),
    );
  }
}

const AUDIO_TYPES = new Set([
  "audio/aac",
  "audio/flac",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/opus",
  "audio/wav",
  "audio/webm",
  "audio/x-aac",
  "audio/x-flac",
  "audio/x-m4a",
  "audio/x-wav",
  "application/ogg",
]);

export function commentAttachmentContentType(type: string) {
  return isCardCoverType(type) || AUDIO_TYPES.has(type)
    ? type === "application/ogg"
      ? "audio/ogg"
      : type
    : "application/octet-stream";
}

export function commentAttachmentFilename(
  original: string,
  encoding: "latin1" | "utf8" = "latin1",
) {
  const raw = Buffer.from(original, "latin1");
  const decoded = raw.toString("utf8");
  const filename =
    encoding === "latin1" &&
    !decoded.includes("\uFFFD") &&
    raw.toString("latin1") === original
      ? decoded
      : original;
  return (
    Array.from(filename.replace(/[\p{Cc}/\\]/gu, "_").trim())
      .slice(0, 255)
      .join("") || "file"
  );
}
