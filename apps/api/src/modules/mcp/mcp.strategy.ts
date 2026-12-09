import type { NestExpressApplication } from "@nestjs/platform-express";
import { McpStrategy, StreamableHttpTransport } from "@rekog/mcp-nest";

export const mcpTransport = new StreamableHttpTransport();

export const mcpStrategy = new McpStrategy({
  name: "kan",
  version: "0.1.0",
  transports: [mcpTransport],
});

export function configureMcpBodyParser(app: NestExpressApplication) {
  // Base64 file data expands by a third. Keep the higher JSON limit scoped to MCP.
  app.useBodyParser("json", {
    limit: "8mb",
    type: (req) =>
      req.method === "POST" &&
      /^\/mcp\/?(?:\?|$)/i.test(req.url ?? "") &&
      /^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? ""),
  });
  // Nest skips its default JSON parser when one has already been registered.
  app.useBodyParser("json");
}
