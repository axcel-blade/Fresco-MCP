import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    "paint",
    { title: "Paint", description: "Paint something in Fresco from a short brief", argsSchema: { brief: z.string().describe("What to paint") } },
    ({ brief }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Paint this in Adobe Fresco: ${brief}\n` +
              "Check fresco_status first. If a document is open, ask me before you draw in it. Work from large shapes to details, with a layer for each part. " +
              "Look at the canvas with view_canvas after each part and correct what is off. Tell me to keep my hands off the mouse while you draw.",
          },
        },
      ],
    }),
  );
}
