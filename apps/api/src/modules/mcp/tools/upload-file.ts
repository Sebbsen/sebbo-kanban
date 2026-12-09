import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export const uploadFileSchema = z.object({
  filename: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .describe("Original filename including its extension."),
  contentType: z
    .string()
    .max(127)
    .regex(/^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/)
    .default("application/octet-stream")
    .describe("File MIME type, such as image/png or audio/mpeg."),
  contentBase64: z
    .base64()
    .min(4)
    .max(Math.ceil(MAX_UPLOAD_BYTES / 3) * 4)
    .describe("The file bytes in standard Base64, without a data URL prefix."),
});

export const uploadFilesSchema = z
  .array(uploadFileSchema)
  .min(1)
  .max(10)
  .describe("Files to attach. The combined decoded size limit is 5 MiB.");

export function decodeUploadFile({
  contentBase64,
  filename,
  contentType,
}: z.output<typeof uploadFileSchema>) {
  const body = Buffer.from(contentBase64, "base64");
  if (body.length > MAX_UPLOAD_BYTES) {
    throw new BadRequestException("Uploads are limited to 5 MiB per tool call");
  }
  return {
    body,
    size: body.length,
    filename,
    contentType: contentType.toLowerCase(),
  };
}

export function decodeUploadFiles(files: z.output<typeof uploadFileSchema>[]) {
  const decoded = files.map(decodeUploadFile);
  if (
    decoded.reduce((total, file) => total + file.size, 0) > MAX_UPLOAD_BYTES
  ) {
    throw new BadRequestException("Uploads are limited to 5 MiB per tool call");
  }
  return decoded;
}
