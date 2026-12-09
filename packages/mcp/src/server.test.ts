import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { KanClient } from "./client.js";
import { createKanMcpServer } from "./server.js";

describe("createKanMcpServer over Streamable HTTP", () => {
  let httpServer: ReturnType<typeof createServer>;
  let baseUrl: URL;
  const request = vi.fn();
  const client: KanClient = { request };

  beforeEach(async () => {
    request.mockReset();

    httpServer = createServer((req, res) => {
      const mcpServer = createKanMcpServer(client, { allowLocalFiles: true });
      const transport = new NodeStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      res.on("close", () => {
        void transport.close();
        void mcpServer.close();
      });
      void mcpServer
        .connect(transport)
        .then(() => transport.handleRequest(req, res));
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", resolve);
    });
    const { port } = httpServer.address() as AddressInfo;
    baseUrl = new URL(`http://127.0.0.1:${port}/mcp`);
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  });

  it("lists tools and forwards a tool call through to the injected client", async () => {
    request.mockResolvedValueOnce([
      { publicId: "board-123456", name: "Roadmap" },
    ]);

    const mcpClient = new Client({ name: "test-client", version: "0.0.0" });
    const clientTransport = new StreamableHTTPClientTransport(baseUrl);
    await mcpClient.connect(clientTransport);

    const { tools } = await mcpClient.listTools();
    expect(tools.map((t) => t.name)).toContain("list_boards");

    const result = await mcpClient.callTool({
      name: "list_boards",
      arguments: { workspacePublicId: "workspace-123456" },
    });

    expect(request).toHaveBeenCalledWith(
      "GET",
      "/workspaces/workspace-123456/boards",
    );
    const [content] = result.content as { type: string; text: string }[];
    expect(content?.text).toContain("Roadmap");

    await mcpClient.close();
  });

  it("sends local uploads to the card and comment REST endpoints", async () => {
    const mcpClient = new Client({ name: "test-client", version: "0.0.0" });
    await mcpClient.connect(new StreamableHTTPClientTransport(baseUrl));
    const cardPublicId = "card12345678";
    const file = { filePath: fileURLToPath(import.meta.url) };
    const attachmentPublicId = "file12345678";
    request.mockResolvedValueOnce({ publicId: attachmentPublicId });
    request.mockResolvedValue({ success: true });

    try {
      const attachment = await mcpClient.callTool({
        name: "upload_attachment",
        arguments: { cardPublicId, file },
      });
      expect(attachment.isError).toBeFalsy();
      expect(request).toHaveBeenNthCalledWith(
        1,
        "POST",
        `/cards/${cardPublicId}/attachments`,
        expect.any(Blob),
        {
          "Content-Type": "application/octet-stream",
          "X-File-Content-Type": "application/octet-stream",
          "X-Original-Filename": "server.test.ts",
        },
      );

      const cover = await mcpClient.callTool({
        name: "set_card_cover",
        arguments: { cardPublicId, attachmentPublicId },
      });
      expect(cover.isError).toBeFalsy();
      expect(request).toHaveBeenNthCalledWith(
        2,
        "PUT",
        `/cards/${cardPublicId}/attachments/cover`,
        { attachmentPublicId },
      );

      const comment = await mcpClient.callTool({
        name: "add_card_comment_with_attachments",
        arguments: { cardPublicId, comment: "Review", files: [file] },
      });
      expect(comment.isError).toBeFalsy();
      expect(request).toHaveBeenNthCalledWith(
        3,
        "POST",
        `/cards/${cardPublicId}/comments/with-attachments`,
        expect.any(FormData),
      );
      const form = request.mock.calls[2]?.[2] as FormData;
      expect(form.get("comment")).toBe("Review");
      expect(form.get("files")).toMatchObject({
        name: "server.test.ts",
        type: "application/octet-stream",
      });

      const commentPublicId = "comm12345678";
      const existing = await mcpClient.callTool({
        name: "add_card_comment_attachments",
        arguments: { cardPublicId, commentPublicId, files: [file] },
      });
      expect(existing.isError).toBeFalsy();
      expect(request).toHaveBeenNthCalledWith(
        4,
        "POST",
        `/cards/${cardPublicId}/comments/${commentPublicId}/attachments`,
        expect.any(FormData),
      );
    } finally {
      await mcpClient.close();
    }
  });

  it("sends get_board filters as the labels and members params the API reads", async () => {
    request.mockResolvedValueOnce({ publicId: "board-123456", lists: [] });

    const mcpClient = new Client({ name: "test-client", version: "0.0.0" });
    await mcpClient.connect(new StreamableHTTPClientTransport(baseUrl));

    await mcpClient.callTool({
      name: "get_board",
      arguments: {
        boardPublicId: "board-123456",
        labelPublicId: "label-123456",
        memberPublicId: "member-12345",
      },
    });

    expect(request).toHaveBeenCalledWith(
      "GET",
      "/boards/board-123456?labels=label-123456&members=member-12345",
    );

    await mcpClient.close();
  });

  it("still serves clients on the 2025-06-18 protocol", async () => {
    const post = (body: object) =>
      fetch(baseUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-06-18",
        },
        body: JSON.stringify({ jsonrpc: "2.0", ...body }),
      });

    const init = await post({
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "legacy", version: "0.0.0" },
      },
    });
    expect(init.status).toBe(200);
    expect(await init.text()).toContain('"protocolVersion":"2025-06-18"');

    const list = await post({ id: 2, method: "tools/list" });
    expect(list.status).toBe(200);
    expect(await list.text()).toContain("list_boards");
  });
});
