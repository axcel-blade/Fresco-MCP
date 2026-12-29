import { z } from "zod";
import { BRUSH_TOOLS } from "../fresco/adapter.js";

export const confirm = z.boolean().default(false).describe("Must be true. Ask the user first");
export const brushTool = z.enum(BRUSH_TOOLS);
export const coordinate = z.number().min(0).max(16384);
export const point = z.object({ x: coordinate, y: coordinate });
export const pressure = z.number().min(0).max(1);
export const layerIndex = z.number().int().min(1).max(200).describe("Layer number from list_layers. 1 is the top layer");
