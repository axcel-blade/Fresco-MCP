import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { hexToColor } from "../../fresco/color.js";
import { shapeStrokes, type Shape } from "../../fresco/strokes.js";
import { ToolError } from "../../utils/errors.js";
import { brushTool, coordinate, point, pressure } from "../../schemas/common.js";
import { defineTool, WRITE, type ToolContext } from "./registry.js";

export function registerPaintingTools(server: McpServer, ctx: ToolContext): void {
  const { bridge } = ctx;

  defineTool(server, ctx, {
    name: "list_brushes",
    title: "List brushes",
    description: "List the brush categories of a tool, or the brushes in one category. Selects the tool. Only entries that fit in Fresco's window are listed.",
    input: { tool: brushTool.default("pixel_brush"), category: z.string().min(1).max(100).optional().describe("Category to look into, such as Basic") },
    annotations: WRITE,
    handler: (args) => bridge.run("list_brushes", args),
  });

  defineTool(server, ctx, {
    name: "select_brush",
    title: "Select brush",
    description: "Switch to a painting tool, and optionally to one of its brushes. The eraser and smudge tools have brushes too.",
    input: {
      tool: brushTool.default("pixel_brush"),
      category: z.string().min(1).max(100).optional().describe("Category from list_brushes. Required with brush"),
      brush: z.string().min(1).max(100).optional().describe("Brush name from list_brushes"),
    },
    annotations: WRITE,
    handler: async (args) => {
      if (args.brush && !args.category) throw new ToolError("VALIDATION_ERROR", "Give the brush's category too. See list_brushes.");
      return bridge.run("select_brush", args);
    },
  });

  defineTool(server, ctx, {
    name: "set_brush_size",
    title: "Set brush size",
    description: "Set the size of the current brush. Returns the size Fresco took: each brush has its own limits and steps.",
    input: { size: z.number().min(1).max(2000).describe("Size in pixels") },
    annotations: WRITE,
    handler: (args) => bridge.run("set_brush_size", args),
  });

  defineTool(server, ctx, {
    name: "set_color",
    title: "Set color",
    description: "Set the color for brushes and fill. Fresco keeps whole hue, saturation and brightness values, so the result can differ slightly.",
    input: { hex: z.string().regex(/^#?[0-9a-fA-F]{6}$/).describe("Color such as #1E90FF") },
    annotations: WRITE,
    handler: ({ hex }) => bridge.run("set_color", hexToColor(hex)),
  });

  defineTool(server, ctx, {
    name: "draw_strokes",
    title: "Draw strokes",
    description:
      "Draw with the current brush, color and layer, as pen strokes in document pixels. Points are joined by straight lines, and Fresco smooths corners: use many points for curves, and separate strokes for sharp corners.",
    input: {
      strokes: z
        .array(z.array(point.extend({ pressure: pressure.optional().describe("0 to 1") })).min(1).max(1000))
        .min(1)
        .max(100)
        .describe("Each stroke is a list of points"),
      pressure: pressure.default(0.6).describe("Pressure for points without their own"),
    },
    annotations: WRITE,
    handler: ({ strokes, pressure: all }) => bridge.run("draw", { strokes: strokes.map((s) => s.map((p) => ({ x: p.x, y: p.y, pressure: p.pressure ?? all }))) }),
  });

  defineTool(server, ctx, {
    name: "draw_shape",
    title: "Draw shape",
    description: "Draw the outline of a shape with the current brush, color and layer.",
    input: {
      shape: z.discriminatedUnion("type", [
        z.object({ type: z.literal("line"), x1: coordinate, y1: coordinate, x2: coordinate, y2: coordinate }),
        z.object({ type: z.literal("rectangle"), x: coordinate, y: coordinate, width: coordinate, height: coordinate }),
        z.object({ type: z.literal("ellipse"), cx: coordinate, cy: coordinate, rx: coordinate, ry: coordinate }),
        z.object({ type: z.literal("polygon"), points: z.array(point).min(3).max(100) }),
      ]),
      pressure: pressure.default(0.6),
    },
    annotations: WRITE,
    handler: ({ shape, pressure: all }) => bridge.run("draw", { strokes: shapeStrokes(shape as Shape, all) }),
  });

  defineTool(server, ctx, {
    name: "fill_area",
    title: "Fill area",
    description: "Fill the closed area around a point with the current color, using Fresco's Fill tool. Afterwards the Fill tool stays active: use select_brush to draw again.",
    input: { x: coordinate, y: coordinate },
    annotations: WRITE,
    handler: (args) => bridge.run("fill", args),
  });

  const steps = z.number().int().min(1).max(50).default(1);
  for (const direction of ["undo", "redo"] as const) {
    defineTool(server, ctx, {
      name: direction,
      title: direction === "undo" ? "Undo" : "Redo",
      description: `${direction === "undo" ? "Undo" : "Redo"} the last changes. Every stroke is one step.`,
      input: { steps },
      annotations: WRITE,
      handler: (args) => bridge.run("history", { direction, steps: args.steps }),
    });
  }

}
