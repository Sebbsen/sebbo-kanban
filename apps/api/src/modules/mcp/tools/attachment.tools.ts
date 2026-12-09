import { UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import { AttachmentService } from "../../attachment/attachment.service.js";
import {
  AttachmentResponseDto,
  DeleteAttachmentResponseDto,
  SetCardCoverDto,
} from "../../attachment/dto/attachment.dto.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { attachmentPublicId, cardPublicId } from "./public-ids.js";
import { decodeUploadFile, uploadFileSchema } from "./upload-file.js";

const UploadAttachmentSchema = z.object({
  cardPublicId,
  file: uploadFileSchema.describe("File to upload, up to 5 MiB."),
});

const SetCardCoverSchema = SetCardCoverDto.schema.extend({
  cardPublicId,
  attachmentPublicId: SetCardCoverDto.schema.shape.attachmentPublicId.describe(
    "Public ID of an image attachment on the card. Pass null to remove the cover.",
  ),
});

const DeleteAttachmentSchema = z.object({
  attachmentPublicId,
});

@UseFilters(McpExceptionFilter)
@McpController()
export class AttachmentTools {
  constructor(private readonly attachmentService: AttachmentService) {}

  @Tool({
    name: "upload_attachment",
    description:
      "Upload a file as an attachment to a card. To use an uploaded image as a cover, pass the returned publicId to set_card_cover.",
    parameters: UploadAttachmentSchema,
  })
  @McpResponse(AttachmentResponseDto)
  async uploadAttachment(
    @Payload() { cardPublicId, file }: z.infer<typeof UploadAttachmentSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.attachmentService.upload({
      ...decodeUploadFile(file),
      cardPublicId,
      userId: user.id,
    });
  }

  @Tool({
    name: "set_card_cover",
    description:
      "Set or remove a card's image cover. Use upload_attachment to add a new image first.",
    parameters: SetCardCoverSchema,
  })
  @McpResponse(z.object({ success: z.literal(true) }))
  async setCardCover(
    @Payload() args: z.infer<typeof SetCardCoverSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    await this.attachmentService.setCover({ ...args, userId: user.id });
    return { success: true };
  }

  @Tool({
    name: "delete_attachment",
    description:
      "Delete an attachment from a card, on behalf of the current user.",
    parameters: DeleteAttachmentSchema,
  })
  @McpResponse(DeleteAttachmentResponseDto)
  async deleteAttachment(
    @Payload() args: z.infer<typeof DeleteAttachmentSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.attachmentService.delete({
      attachmentPublicId: args.attachmentPublicId,
      userId: user.id,
    });
  }
}
