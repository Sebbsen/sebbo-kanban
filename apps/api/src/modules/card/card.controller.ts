import type { Response } from "express";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiPartialContentResponse,
  ApiProduces,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import {
  attachmentContentDisposition,
  CARD_COVER_TYPES,
} from "@kan/shared/utils";

import type { User } from "../../common/interfaces/user.interface.js";
import type { CommentUpload } from "./comment-upload.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { NoContent } from "../../common/decorators/no-content.decorator.js";
import { OptionalAuthGuard } from "../../common/guards/optional-auth.guard.js";
import { CardService } from "./card.service.js";
import {
  CommentFileCleanupInterceptor,
  CommentFilesInterceptor,
  commentFilesSchema,
} from "./comment-upload.js";
import {
  ActivitiesQueryDto,
  ActivitiesResponseDto,
  AttachmentImageQueryDto,
  CardDetailDto,
  CommentDetailResponseDto,
  CommentDto,
  CommentWithAttachmentsDto,
  CreateCardDto,
  DuplicateCardDto,
  SetCardCommentPinDto,
  SetCardPinLatestDto,
  UpdateCardDto,
} from "./dto/card.dto.js";

@AuthenticatedController("Cards", "cards")
export class CardController {
  constructor(private readonly cardService: CardService) {}

  @Post()
  @ApiOperation({ operationId: "createCard", summary: "Create a card" })
  @ZodResponse({ status: 201, type: CardDetailDto })
  async create(@CurrentUser() user: User, @Body() input: CreateCardDto) {
    return this.cardService.create({
      ...input,
      userId: user.id,
      userName: user.name,
    });
  }

  @Patch(":cardPublicId")
  @ApiOperation({ operationId: "updateCard", summary: "Update a card" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: CardDetailDto })
  async update(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: UpdateCardDto,
  ) {
    return this.cardService.update({
      cardPublicId,
      ...input,
      userId: user.id,
      userName: user.name,
    });
  }

  @Delete(":cardPublicId")
  @ApiOperation({ operationId: "deleteCard", summary: "Delete a card" })
  @ApiParam({ name: "cardPublicId" })
  @NoContent()
  async delete(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
  ) {
    await this.cardService.delete({
      cardPublicId,
      userId: user.id,
      userName: user.name,
    });
  }

  @Post(":cardPublicId/archive")
  @ApiOperation({ operationId: "archiveCard", summary: "Archive a card" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: CardDetailDto })
  async archive(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
  ) {
    return this.cardService.archive({
      cardPublicId,
      userId: user.id,
      userName: user.name,
    });
  }

  @Post(":cardPublicId/unarchive")
  @ApiOperation({ operationId: "unarchiveCard", summary: "Unarchive a card" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: CardDetailDto })
  async unarchive(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
  ) {
    return this.cardService.unarchive({
      cardPublicId,
      userId: user.id,
      userName: user.name,
    });
  }

  @Post(":cardPublicId/duplicate")
  @ApiOperation({ operationId: "duplicateCard", summary: "Duplicate a card" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 201, type: CardDetailDto })
  async duplicate(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: DuplicateCardDto,
  ) {
    return this.cardService.duplicate({
      cardPublicId,
      ...input,
      userId: user.id,
    });
  }

  @Post(":cardPublicId/comments")
  @ApiOperation({ operationId: "addCardComment", summary: "Add a comment" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 201, type: CommentDetailResponseDto })
  async addComment(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: CommentDto,
  ) {
    return this.cardService.addComment({
      cardPublicId,
      comment: input.comment,
      userId: user.id,
    });
  }

  @Post(":cardPublicId/comments/with-attachments")
  @ApiOperation({
    operationId: "addCardCommentWithAttachments",
    summary: "Add a comment with files",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["files"],
      properties: {
        comment: { type: "string", maxLength: 10000 },
        files: commentFilesSchema,
      },
    },
  })
  @UseInterceptors(CommentFileCleanupInterceptor, CommentFilesInterceptor)
  @ZodResponse({ status: 201, type: CommentDetailResponseDto })
  async addCommentWithAttachments(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: CommentWithAttachmentsDto,
    @UploadedFiles() files: CommentUpload[] | undefined,
  ) {
    if (!files?.length)
      throw new BadRequestException("Attach at least one file");
    return this.cardService.addComment({
      cardPublicId,
      comment: input.comment,
      userId: user.id,
      files,
    });
  }

  @Post(":cardPublicId/comments/:commentPublicId/attachments")
  @ApiOperation({
    operationId: "addCardCommentAttachments",
    summary: "Attach files to an existing comment",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "commentPublicId" })
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["files"],
      properties: { files: commentFilesSchema },
    },
  })
  @UseInterceptors(CommentFileCleanupInterceptor, CommentFilesInterceptor)
  @NoContent()
  async addCommentAttachments(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("commentPublicId") commentPublicId: string,
    @UploadedFiles() files: CommentUpload[] | undefined,
  ) {
    if (!files?.length)
      throw new BadRequestException("Attach at least one file");
    await this.cardService.addCommentAttachments({
      cardPublicId,
      commentPublicId,
      userId: user.id,
      files,
    });
  }

  @Get(":cardPublicId/comments/:commentPublicId")
  @ApiOperation({ operationId: "getCardComment", summary: "Get a comment" })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "commentPublicId" })
  @ZodResponse({ status: 200, type: CommentDetailResponseDto })
  async getComment(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("commentPublicId") commentPublicId: string,
  ) {
    return this.cardService.getComment({
      cardPublicId,
      commentPublicId,
      userId: user.id,
    });
  }

  @Patch(":cardPublicId/comments/:commentPublicId")
  @ApiOperation({
    operationId: "updateCardComment",
    summary: "Update a comment",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "commentPublicId" })
  @ZodResponse({ status: 200, type: CommentDetailResponseDto })
  async updateComment(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("commentPublicId") commentPublicId: string,
    @Body() input: CommentDto,
  ) {
    return this.cardService.updateComment({
      cardPublicId,
      commentPublicId,
      comment: input.comment,
      userId: user.id,
    });
  }

  @Put(":cardPublicId/comments/:commentPublicId/pin")
  @ApiOperation({
    operationId: "setCardCommentPin",
    summary: "Pin or unpin a comment on its card",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "commentPublicId" })
  @NoContent()
  async setCommentPin(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("commentPublicId") commentPublicId: string,
    @Body() input: SetCardCommentPinDto,
  ) {
    await this.cardService.setCommentPin({
      cardPublicId,
      commentPublicId,
      pinned: input.pinned,
      userId: user.id,
    });
  }

  @Put(":cardPublicId/comments/pin-latest")
  @ApiOperation({
    operationId: "setCardPinLatest",
    summary: "Automatically pin the newest comment on a card",
  })
  @ApiParam({ name: "cardPublicId" })
  @NoContent()
  async setPinLatest(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Body() input: SetCardPinLatestDto,
  ) {
    await this.cardService.setPinLatest({
      cardPublicId,
      enabled: input.enabled,
      userId: user.id,
    });
  }

  @Delete(":cardPublicId/comments/:commentPublicId")
  @ApiOperation({
    operationId: "deleteCardComment",
    summary: "Delete a comment",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "commentPublicId" })
  @NoContent()
  async deleteComment(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("commentPublicId") commentPublicId: string,
  ) {
    await this.cardService.deleteComment({
      cardPublicId,
      commentPublicId,
      userId: user.id,
    });
  }

  @Put(":cardPublicId/labels/:labelPublicId")
  @ApiOperation({
    operationId: "addCardLabel",
    summary: "Add a label to a card",
    description: "Does nothing if the card already has the label.",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "labelPublicId" })
  @NoContent()
  async addLabel(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("labelPublicId") labelPublicId: string,
  ) {
    await this.cardService.addLabel({
      cardPublicId,
      labelPublicId,
      userId: user.id,
    });
  }

  @Delete(":cardPublicId/labels/:labelPublicId")
  @ApiOperation({
    operationId: "removeCardLabel",
    summary: "Remove a label from a card",
    description: "Does nothing if the card doesn't have the label.",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "labelPublicId" })
  @NoContent()
  async removeLabel(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("labelPublicId") labelPublicId: string,
  ) {
    await this.cardService.removeLabel({
      cardPublicId,
      labelPublicId,
      userId: user.id,
    });
  }

  @Put(":cardPublicId/members/:workspaceMemberPublicId")
  @ApiOperation({
    operationId: "addCardMember",
    summary: "Add a member to a card",
    description: "Does nothing if the member is already on the card.",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "workspaceMemberPublicId" })
  @NoContent()
  async addMember(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("workspaceMemberPublicId") workspaceMemberPublicId: string,
  ) {
    await this.cardService.addMember({
      cardPublicId,
      workspaceMemberPublicId,
      userId: user.id,
    });
  }

  @Delete(":cardPublicId/members/:workspaceMemberPublicId")
  @ApiOperation({
    operationId: "removeCardMember",
    summary: "Remove a member from a card",
    description: "Does nothing if the member isn't on the card.",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "workspaceMemberPublicId" })
  @NoContent()
  async removeMember(
    @CurrentUser() user: User,
    @Param("cardPublicId") cardPublicId: string,
    @Param("workspaceMemberPublicId") workspaceMemberPublicId: string,
  ) {
    await this.cardService.removeMember({
      cardPublicId,
      workspaceMemberPublicId,
      userId: user.id,
    });
  }
}

// Cards on public boards are readable anonymously; for private boards the
// service requires a user with card:view and board access.
@ApiTags("Cards")
@UseGuards(OptionalAuthGuard)
@Controller("cards")
export class CardReadController {
  constructor(private readonly cardService: CardService) {}

  @Get(":cardPublicId/attachments/:attachmentPublicId/image")
  @ApiOperation({
    operationId: "getCardAttachmentImage",
    summary: "Get an attachment image or the first frame of a GIF",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "attachmentPublicId" })
  @ApiProduces(...CARD_COVER_TYPES)
  @ApiOkResponse({ schema: { type: "string", format: "binary" } })
  @Header("Cache-Control", "private, max-age=60")
  @Header("Vary", "Cookie, Authorization, X-Api-Key")
  @Header("X-Content-Type-Options", "nosniff")
  async getAttachmentImage(
    @CurrentUser() user: User | undefined,
    @Param("cardPublicId") cardPublicId: string,
    @Param("attachmentPublicId") attachmentPublicId: string,
    @Query() query: AttachmentImageQueryDto,
  ) {
    return this.cardService.getAttachmentImage({
      cardPublicId,
      attachmentPublicId,
      animated: query.animated === "true",
      userId: user?.id,
    });
  }

  @Get(
    ":cardPublicId/comments/:commentPublicId/attachments/:attachmentPublicId",
  )
  @ApiOperation({
    operationId: "getCardCommentAttachment",
    summary: "Preview or download a comment attachment",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "commentPublicId" })
  @ApiParam({ name: "attachmentPublicId" })
  @ApiQuery({ name: "download", required: false, enum: ["1"] })
  @ApiQuery({
    name: "preview",
    required: false,
    enum: ["1"],
    description: "Return the first frame of a GIF",
  })
  @ApiProduces("application/octet-stream")
  @ApiOkResponse({ schema: { type: "string", format: "binary" } })
  @ApiPartialContentResponse({ schema: { type: "string", format: "binary" } })
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async getCommentAttachment(
    @CurrentUser() user: User | undefined,
    @Param("cardPublicId") cardPublicId: string,
    @Param("commentPublicId") commentPublicId: string,
    @Param("attachmentPublicId") attachmentPublicId: string,
    @Query("download") download: string | undefined,
    @Query("preview") preview: string | undefined,
    @Headers("range") range: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const file = await this.cardService.getCommentAttachment({
      cardPublicId,
      commentPublicId,
      attachmentPublicId,
      userId: user?.id,
      range,
      preview: preview === "1" && download !== "1",
    });
    response.setHeader("Accept-Ranges", file.acceptRanges);
    if (file.contentRange) {
      response.status(206);
      response.setHeader("Content-Range", file.contentRange);
    }
    return new StreamableFile(file.body, {
      type: file.contentType,
      length: file.size,
      disposition:
        download === "1" || file.contentType === "application/octet-stream"
          ? attachmentContentDisposition(file.filename)
          : undefined,
    });
  }

  @Get(":cardPublicId")
  @ApiOperation({ operationId: "getCard", summary: "Get a card by public ID" })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: CardDetailDto })
  async byId(
    @CurrentUser() user: User | undefined,
    @Param("cardPublicId") cardPublicId: string,
  ) {
    return this.cardService.byId({ cardPublicId, userId: user?.id });
  }

  @Get(":cardPublicId/activities")
  @ApiOperation({
    operationId: "getCardActivities",
    summary: "Get a card's activities, paginated",
  })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: ActivitiesResponseDto })
  async getActivities(
    @CurrentUser() user: User | undefined,
    @Param("cardPublicId") cardPublicId: string,
    @Query() query: ActivitiesQueryDto,
  ) {
    return this.cardService.getActivities({
      cardPublicId,
      ...query,
      userId: user?.id,
    });
  }
}
