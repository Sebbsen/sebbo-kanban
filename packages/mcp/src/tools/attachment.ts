import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { basename, extname } from "node:path";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import type { KanClient } from "../client.js";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

const contentTypes: Readonly<Record<string, string>> = {
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
};

const cardPublicId = z
  .string()
  .regex(/^[\w-]{12}$/)
  .describe("The card's public ID.");
const commentPublicId = z
  .string()
  .regex(/^[\w-]{12}$/)
  .describe("The comment's public ID.");
const localFileSchema = z.object({
  filePath: z
    .string()
    .min(1)
    .describe("Path on this computer to a file the user asked to upload."),
  contentType: z
    .string()
    .max(127)
    .regex(/^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/)
    .optional()
    .describe(
      "File MIME type. Common image and audio types are inferred from the extension.",
    ),
});
const localFilesSchema = z
  .array(localFileSchema)
  .min(1)
  .max(10)
  .describe("Local files to attach, up to 50 MiB combined.");

async function readLocalFile(
  { filePath, contentType }: z.infer<typeof localFileSchema>,
  remainingBytes = MAX_UPLOAD_BYTES,
) {
  const file = await open(filePath, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stats = await file.stat();
    const { size } = stats;
    if (!stats.isFile() || size === 0)
      throw new Error("Choose a non-empty regular file.");
    if (size > remainingBytes)
      throw new Error("Uploads are limited to 50 MiB per tool call.");

    const bytes = new Uint8Array(size);
    let offset = 0;
    while (offset < size) {
      const { bytesRead } = await file.read(bytes, offset, size - offset);
      if (bytesRead === 0)
        throw new Error("The file changed while being read.");
      offset += bytesRead;
    }
    const name = basename(filePath);
    const type =
      contentType?.toLowerCase() ??
      contentTypes[extname(name).toLowerCase()] ??
      "application/octet-stream";
    return { name, blob: new Blob([bytes], { type }) };
  } finally {
    await file.close();
  }
}

async function commentForm(
  files: z.infer<typeof localFilesSchema>,
  comment?: string,
) {
  const form = new FormData();
  if (comment !== undefined) form.set("comment", comment);
  let remainingBytes = MAX_UPLOAD_BYTES;
  for (const file of files) {
    const { name, blob } = await readLocalFile(file, remainingBytes);
    form.append("files", blob, name);
    remainingBytes -= blob.size;
  }
  return form;
}

const result = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
});

export function registerAttachmentTools(
  server: McpServer,
  client: KanClient,
  allowLocalFiles: boolean,
) {
  server.registerTool(
    "set_card_cover",
    {
      description:
        "Set or remove a card's image cover. Use upload_attachment to add a new image first.",
      inputSchema: z.object({
        cardPublicId,
        attachmentPublicId: z
          .string()
          .regex(/^[\w-]{12}$/)
          .nullable()
          .describe(
            "Public ID of an image attachment on the card. Pass null to remove the cover.",
          ),
      }),
    },
    async ({ cardPublicId, attachmentPublicId }) =>
      result(
        await client.request(
          "PUT",
          `/cards/${cardPublicId}/attachments/cover`,
          { attachmentPublicId },
        ),
      ),
  );

  if (!allowLocalFiles) return;

  server.registerTool(
    "upload_attachment",
    {
      description:
        "Upload a local file as an attachment to a card. To use an uploaded image as a cover, pass the returned publicId to set_card_cover.",
      inputSchema: z.object({
        cardPublicId,
        file: localFileSchema.describe("Local file to upload, up to 50 MiB."),
      }),
    },
    async ({ cardPublicId, file }) => {
      const { name, blob } = await readLocalFile(file);
      return result(
        await client.request(
          "POST",
          `/cards/${cardPublicId}/attachments`,
          blob,
          {
            "Content-Type": "application/octet-stream",
            "X-File-Content-Type": blob.type,
            "X-Original-Filename": encodeURIComponent(name),
          },
        ),
      );
    },
  );

  server.registerTool(
    "add_card_comment_with_attachments",
    {
      description:
        "Post a new comment with local files. The comment text is optional.",
      inputSchema: z.object({
        cardPublicId,
        comment: z
          .string()
          .max(10000)
          .optional()
          .describe("Comment text. Omit to post only the files."),
        files: localFilesSchema,
      }),
    },
    async ({ cardPublicId, comment, files }) =>
      result(
        await client.request(
          "POST",
          `/cards/${cardPublicId}/comments/with-attachments`,
          await commentForm(files, comment),
        ),
      ),
  );

  server.registerTool(
    "add_card_comment_attachments",
    {
      description: "Attach local files to an existing comment on a card.",
      inputSchema: z.object({
        cardPublicId,
        commentPublicId,
        files: localFilesSchema,
      }),
    },
    async ({ cardPublicId, commentPublicId, files }) =>
      result(
        await client.request(
          "POST",
          `/cards/${cardPublicId}/comments/${commentPublicId}/attachments`,
          await commentForm(files),
        ),
      ),
  );
}
