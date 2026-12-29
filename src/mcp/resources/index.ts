import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolContext } from "../tools/registry.js";

export function registerResources(server: McpServer, ctx: ToolContext): void {
  server.registerResource(
    "status",
    "fresco://status",
    { title: "Fresco status", description: "What Fresco is showing now", mimeType: "application/json" },
    async (uri) => {
      const status = await ctx.bridge.run("status", {});
      return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify({ source: ctx.bridge.source, ...status }, null, 2) }] };
    },
  );
}
