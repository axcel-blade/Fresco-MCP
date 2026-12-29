import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerDocumentTools } from "./documents.js";
import { registerLayerTools } from "./layers.js";
import { registerPaintingTools } from "./painting.js";
import type { ToolContext } from "./registry.js";

export function registerTools(server: McpServer, ctx: ToolContext): void {
  registerDocumentTools(server, ctx);
  registerPaintingTools(server, ctx);
  registerLayerTools(server, ctx);
}
