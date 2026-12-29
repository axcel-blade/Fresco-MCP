import { readFileSync } from "node:fs";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { PROJECT_ROOT, type AppConfig } from "./config/index.js";
import { registerPrompts } from "./mcp/prompts/index.js";
import { registerResources } from "./mcp/resources/index.js";
import { registerTools } from "./mcp/tools/index.js";
import type { AppAdapter } from "./fresco/adapter.js";
import { FrescoAdapter } from "./fresco/app-adapter.js";
import { PowerShellHelper } from "./fresco/helper.js";
import { AppBridge } from "./fresco/bridge.js";
import { MockAdapter } from "./fresco/mock-adapter.js";
import { PathPolicy } from "./utils/paths.js";

/** The version comes from package.json, so a release changes only one file. */
const pkg = JSON.parse(readFileSync(join(PROJECT_ROOT, "package.json"), "utf8")) as { name: string; version: string };
export const SERVER_INFO = { name: pkg.name, version: pkg.version };

export function createServer(config: AppConfig, adapter: AppAdapter = config.adapter === "mock" ? new MockAdapter() : new FrescoAdapter(new PowerShellHelper())): McpServer {
  const server = new McpServer(SERVER_INFO, {
    instructions:
      "Controls Adobe Fresco on Windows by working its window, so Fresco comes to the front and the user should not type or click meanwhile. " +
      "Start with fresco_status. Coordinates: document pixels, origin top-left, x right, y DOWN. Look at the result with view_canvas; " +
      "never claim visual inspection without it. Documents are saved to the user's Creative Cloud. " +
      "When a tool returns DIALOG_OPEN, ask the user which button to press. Every result states its source (fresco or mock). " +
      "Destructive tools need confirm: true or overwrite: true after asking the user.",
  });
  const ctx = { bridge: new AppBridge(adapter, config.timeoutMs), config, paths: new PathPolicy(config.allowedPaths) };
  server.server.onclose = () => adapter.close?.();
  registerTools(server, ctx);
  registerResources(server, ctx);
  registerPrompts(server);
  return server;
}
