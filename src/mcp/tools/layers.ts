import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { LAYER_ACTIONS, type LayerAction } from "../../fresco/adapter.js";
import { confirm, layerIndex } from "../../schemas/common.js";
import { defineTool, DESTRUCTIVE, READ_ONLY, requireConfirm, WRITE, type ToolContext } from "./registry.js";

const ACTIONS = Object.keys(LAYER_ACTIONS) as [LayerAction, ...LayerAction[]];

export function registerLayerTools(server: McpServer, ctx: ToolContext): void {
  const { bridge } = ctx;

  defineTool(server, ctx, {
    name: "list_layers",
    title: "List layers",
    description: "List the layers from top to bottom. Only layers that fit in Fresco's window are listed.",
    input: {},
    annotations: READ_ONLY,
    handler: () => bridge.run("list_layers", {}),
  });

  defineTool(server, ctx, {
    name: "add_layer",
    title: "Add layer",
    description: "Add an empty layer above the selected one, and select it.",
    input: {},
    annotations: WRITE,
    handler: () => bridge.run("add_layer", {}),
  });

  defineTool(server, ctx, {
    name: "set_layer",
    title: "Select and set layer",
    description: "Select a layer for drawing, and optionally set its opacity and blend mode.",
    input: {
      index: layerIndex,
      opacity: z.number().int().min(0).max(100).optional().describe("Percent"),
      blendMode: z.string().min(1).max(60).optional().describe("Name as Fresco shows it, such as Multiply"),
    },
    annotations: WRITE,
    handler: (args) => bridge.run("set_layer", args),
  });

  defineTool(server, ctx, {
    name: "layer_action",
    title: "Layer action",
    description: "Duplicate, hide, show, lock, unlock, mask, convert to pixels, merge down or delete a layer. Returns the layers. merge_down and delete need confirm: true.",
    input: { index: layerIndex, action: z.enum(ACTIONS), confirm },
    annotations: DESTRUCTIVE,
    handler: async ({ index, action, confirm: ok }) => {
      if (action === "delete" || action === "merge_down") requireConfirm(ok, `This will ${action.replace("_", " ")} layer ${index}.`);
      return bridge.run("layer_action", { index, action });
    },
  });
}
