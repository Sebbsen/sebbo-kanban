/// <reference types="vite/client" />
import type { Type } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { GUARDS_METADATA, MODULE_METADATA } from "@nestjs/common/constants.js";
import { Test } from "@nestjs/testing";
import { MCP_TOOL_METADATA_KEY } from "@rekog/mcp-nest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { AuthGuard } from "../../../common/guards/auth.guard.js";
import { AttachmentService } from "../../attachment/attachment.service.js";
import { CardService } from "../../card/card.service.js";
import { WorkspaceService } from "../../workspace/workspace.service.js";
import { McpPlanGuard } from "../mcp-plan.guard.js";
import { MCP_RESPONSE_SCHEMA } from "../mcp-response.js";
import { McpHttpController } from "../mcp.controller.js";
import { McpModule } from "../mcp.module.js";
import { configureMcpBodyParser, mcpStrategy } from "../mcp.strategy.js";

const all = vi.fn();
const upload = vi.fn();
const setCover = vi.fn();
const addComment = vi.fn();
const addCommentAttachments = vi.fn();
let app: NestExpressApplication;
let baseUrl: string;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    controllers: Reflect.getMetadata(
      MODULE_METADATA.CONTROLLERS,
      McpModule,
    ) as Type[],
    providers: [
      { provide: WorkspaceService, useValue: { all } },
      { provide: AttachmentService, useValue: { upload, setCover } },
      { provide: CardService, useValue: { addComment, addCommentAttachments } },
    ],
  })
    .useMocker(() => ({}))
    .overrideGuard(AuthGuard)
    .useValue({
      canActivate: (ctx: {
        switchToHttp: () => { getRequest: () => { user: unknown } };
      }) => {
        ctx.switchToHttp().getRequest().user = { id: "user_1" };
        return true;
      },
    })
    .overrideGuard(McpPlanGuard)
    .useValue({ canActivate: () => true })
    .compile();

  app = module.createNestApplication<NestExpressApplication>();
  configureMcpBodyParser(app);
  mcpStrategy.setHttpAdapter(app.getHttpAdapter());
  app.connectMicroservice({ strategy: mcpStrategy });
  await app.startAllMicroservices();
  await app.listen(0, "127.0.0.1");
  baseUrl = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

interface RpcResponse {
  result: { tools?: { name: string }[]; isError?: boolean; content?: unknown };
}

const rpc = async (method: string, params: object) => {
  const res = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return { status: res.status, body: (await res.json()) as RpcResponse };
};

it("serves the tools over the MCP HTTP route with the authenticated user", async () => {
  all.mockResolvedValue([
    {
      role: "admin",
      workspace: {
        id: 7,
        publicId: "ws_acme12345",
        name: "Acme",
        description: null,
        slug: "acme",
        plan: "free",
        weekStartDay: 1,
        cardPrefix: "ACM",
        deletedAt: null,
      },
    },
  ]);

  const list = await rpc("tools/list", {});
  expect(list.status).toBe(200);
  expect(list.body.result.tools?.map((t) => t.name)).toContain(
    "list_workspaces",
  );

  const call = await rpc("tools/call", {
    name: "list_workspaces",
    arguments: {},
  });
  expect(all).toHaveBeenCalledWith({ userId: "user_1" });
  expect(call.body.result.isError).toBeFalsy();
  expect(JSON.stringify(call.body.result.content)).toContain("ws_acme12345");
  expect(JSON.stringify(call.body.result.content)).not.toContain('\\"id\\"');
});

it("gives every tool a response schema so internal fields are stripped", () => {
  const missing = Object.values(
    import.meta.glob<Record<string, unknown>>("../tools/*.tools.ts", {
      eager: true,
    }),
  )
    .flatMap((exports) => Object.values(exports))
    .filter((value): value is Type => typeof value === "function")
    .flatMap((cls) =>
      Object.values(Object.getOwnPropertyDescriptors(cls.prototype ?? {})),
    )
    .map(({ value }: { value?: unknown }) => value)
    .filter(
      (value): value is object =>
        typeof value === "function" &&
        !!Reflect.getMetadata(MCP_TOOL_METADATA_KEY, value),
    )
    .filter((tool) => !Reflect.getMetadata(MCP_RESPONSE_SCHEMA, tool))
    .map(
      (tool) =>
        (Reflect.getMetadata(MCP_TOOL_METADATA_KEY, tool) as { name: string })
          .name,
    );
  expect(missing).toEqual([]);
});

it("returns a tool's Nest exception message as an error result", async () => {
  all.mockResolvedValue([]);

  const call = await rpc("tools/call", {
    name: "find_workspace_by_name",
    arguments: { name: "Missing" },
  });
  expect(call.body.result.isError).toBe(true);
  expect(JSON.stringify(call.body.result.content)).toMatch(/Missing/);
});

it("uploads binary data above the default JSON limit and sets it as the card cover", async () => {
  const cardPublicId = "card12345678";
  const attachmentPublicId = "file12345678";
  const body = Buffer.alloc(128 * 1024, 255);
  upload.mockResolvedValueOnce({
    publicId: attachmentPublicId,
    filename: "cover.png",
    originalFilename: "cover.png",
    contentType: "image/png",
    size: body.length,
    createdAt: "2026-01-01T00:00:00.000Z",
  });

  const call = await rpc("tools/call", {
    name: "upload_attachment",
    arguments: {
      cardPublicId,
      file: {
        filename: "cover.png",
        contentType: "image/png",
        contentBase64: body.toString("base64"),
      },
    },
  });
  expect(call.status).toBe(200);
  expect(call.body.result.isError).toBeFalsy();
  expect(JSON.stringify(call.body.result.content)).toContain(
    attachmentPublicId,
  );
  expect(upload).toHaveBeenCalledWith({
    cardPublicId,
    body,
    filename: "cover.png",
    contentType: "image/png",
    size: body.length,
    userId: "user_1",
  });

  for (const cover of [attachmentPublicId, null]) {
    const call = await rpc("tools/call", {
      name: "set_card_cover",
      arguments: { cardPublicId, attachmentPublicId: cover },
    });
    expect(call.body.result.isError).toBeFalsy();
    expect(setCover).toHaveBeenLastCalledWith({
      cardPublicId,
      attachmentPublicId: cover,
      userId: "user_1",
    });
  }
});

it("uploads files to new and existing comments, and rejects malformed file data", async () => {
  const cardPublicId = "card12345678";
  const commentPublicId = "comm12345678";
  const file = { filename: "Notiz.txt", contentBase64: "aGk=" };
  const decodedFile = {
    body: Buffer.from("hi"),
    filename: file.filename,
    size: 2,
    contentType: "application/octet-stream",
  };
  addComment.mockResolvedValueOnce({
    publicId: commentPublicId,
    createdBy: "user_1",
    comment: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: null,
  });

  const newComment = await rpc("tools/call", {
    name: "add_card_comment_with_attachments",
    arguments: { cardPublicId, files: [file] },
  });
  expect(newComment.body.result.isError).toBeFalsy();
  expect(addComment).toHaveBeenCalledWith({
    cardPublicId,
    comment: "",
    userId: "user_1",
    files: [decodedFile],
  });

  const existingComment = await rpc("tools/call", {
    name: "add_card_comment_attachments",
    arguments: { cardPublicId, commentPublicId, files: [file] },
  });
  expect(existingComment.body.result.isError).toBeFalsy();
  expect(addCommentAttachments).toHaveBeenCalledWith({
    cardPublicId,
    commentPublicId,
    userId: "user_1",
    files: [decodedFile],
  });

  addCommentAttachments.mockClear();
  const invalid = await rpc("tools/call", {
    name: "add_card_comment_attachments",
    arguments: {
      cardPublicId,
      commentPublicId,
      files: [{ ...file, contentBase64: "not base64" }],
    },
  });
  expect(invalid.body.result.isError).toBe(true);
  expect(addCommentAttachments).not.toHaveBeenCalled();
});

it("registers every @Tool in the tools folder with the MCP module", async () => {
  const toolFiles = import.meta.glob<Record<string, unknown>>(
    "../tools/*.tools.ts",
    { eager: true },
  );
  const declared = Object.values(toolFiles)
    .flatMap((exports) => Object.values(exports))
    .filter((value): value is Type => typeof value === "function")
    .flatMap((cls) =>
      Object.values(Object.getOwnPropertyDescriptors(cls.prototype ?? {})).map(
        ({ value }: { value?: unknown }) =>
          typeof value === "function"
            ? (
                Reflect.getMetadata(MCP_TOOL_METADATA_KEY, value) as
                  { name: string } | undefined
              )?.name
            : undefined,
      ),
    )
    .filter((name): name is string => !!name)
    .sort();

  const list = await rpc("tools/list", {});
  expect(declared).toHaveLength(85);
  expect(list.body.result.tools?.map((t) => t.name).sort()).toEqual(declared);
});

it("guards the MCP route with auth and the paid-plan check", () => {
  expect(Reflect.getMetadata(GUARDS_METADATA, McpHttpController)).toEqual([
    AuthGuard,
    McpPlanGuard,
  ]);
});
