import type { Color } from "./color.js";
import type { PenPoint } from "./strokes.js";

export const TOOLS = {
  pixel_brush: "GEMToolbarPixelBrush",
  live_brush: "GEMToolbarLiveBrush",
  vector_brush: "GEMToolbarVectorBrush",
  eraser: "GEMToolbarEraser",
  smudge: "GEMToolbarSmudgeBrush",
} as const;
export type BrushTool = keyof typeof TOOLS;
export const BRUSH_TOOLS = Object.keys(TOOLS) as [BrushTool, ...BrushTool[]];

/** Entries of Fresco's "Layer actions" menu. It shows only those that apply to the layer. */
export const LAYER_ACTIONS = {
  duplicate: "GEMLayerMoreMenuDuplicateButton",
  hide: "GEMLayerMoreMenuHideLayerButton",
  show: "GEMLayerMoreMenuShowLayerButton",
  lock: "GEMLayerMoreMenuLockButton",
  unlock: "GEMLayerMoreMenuUnlockButton",
  add_mask: "GEMLayerMoreMenuAddMaskButton",
  convert_to_pixels: "GEMLayerMoreMenuRasterizeLayerButton",
  merge_down: "GEMLayerMoreMenuMergeButton",
  delete: "GEMLayerMoreMenuDeleteLayerButton",
} as const;
export type LayerAction = keyof typeof LAYER_ACTIONS;

export const EXPORT_FORMATS = ["png", "jpg", "psd", "pdf"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface Dialog {
  title: string;
  text: string;
  buttons: string[];
}
export interface Status {
  installed: boolean;
  running: boolean;
  version: string | null;
  screen: "closed" | "home" | "canvas" | "other";
  document: string | null;
  dialog: Dialog | null;
}
export interface DocumentInfo {
  name: string;
  width: number;
  height: number;
  unsavedChanges: boolean;
}
export interface Layer {
  /** 1 is the top layer. */
  index: number;
  name: string;
}
export interface BrushInfo {
  tool: BrushTool;
  size: number | null;
}
export interface Picture {
  png: string;
  width: number;
  height: number;
}

/**
 * Everything the server may ask Fresco to do. This list is the allowlist: add an operation here,
 * then implement it in every adapter. Never add one that runs code sent by the client.
 */
export interface Operations {
  status: { args: Record<string, never>; result: Status };
  launch: { args: Record<string, never>; result: Status };
  answer_dialog: { args: { button: string }; result: Status };
  list_recent: { args: Record<string, never>; result: { name: string }[] };
  create_document: { args: { width: number; height: number }; result: DocumentInfo };
  open_recent: { args: { name: string }; result: DocumentInfo };
  open_file: { args: { path: string }; result: DocumentInfo };
  document_info: { args: Record<string, never>; result: DocumentInfo };
  save_document: { args: Record<string, never>; result: { name: string } };
  close_document: { args: Record<string, never>; result: { name: string } };
  export_document: { args: { path: string; format: ExportFormat }; result: { path: string; bytes: number } };
  view_canvas: { args: { maxSize: number }; result: Picture };
  place_image: { args: { path: string }; result: { layers: Layer[] } };
  list_brushes: { args: { tool: BrushTool; category?: string }; result: { categories?: string[]; brushes?: string[] } };
  select_brush: { args: { tool: BrushTool; category?: string; brush?: string }; result: BrushInfo };
  set_brush_size: { args: { size: number }; result: { size: number } };
  set_color: { args: Color; result: Color };
  draw: { args: { strokes: PenPoint[][] }; result: { strokes: number } };
  fill: { args: { x: number; y: number }; result: { x: number; y: number } };
  history: { args: { direction: "undo" | "redo"; steps: number }; result: { steps: number } };
  list_layers: { args: Record<string, never>; result: Layer[] };
  add_layer: { args: Record<string, never>; result: Layer[] };
  set_layer: { args: { index: number; opacity?: number; blendMode?: string }; result: { index: number; opacity: number; blendMode: string } };
  layer_action: { args: { index: number; action: LayerAction }; result: Layer[] };
}

export type Operation = keyof Operations;

/** One way to reach Fresco. */
export interface AppAdapter {
  readonly source: "fresco" | "mock";
  /** Stop waiting, and stop the work if possible, when `signal` aborts. */
  run<O extends Operation>(op: O, args: Operations[O]["args"], signal: AbortSignal): Promise<Operations[O]["result"]>;
  close?(): void;
}
