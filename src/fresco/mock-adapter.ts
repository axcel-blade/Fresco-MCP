import { writeFileSync } from "node:fs";
import { ToolError } from "../utils/errors.js";
import type { AppAdapter, DocumentInfo, Operation, Operations } from "./adapter.js";

type Handlers = { [O in Operation]: (args: Operations[O]["args"]) => Operations[O]["result"] };
interface MockLayer {
  name: string;
  opacity: number;
  blendMode: string;
}

const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** In-memory stand-in for Fresco, for automated tests. Its results are always labelled "mock". */
export class MockAdapter implements AppAdapter {
  readonly source = "mock";
  private running = false;
  private doc: DocumentInfo | undefined;
  private recent: DocumentInfo[] = [];
  private layers: MockLayer[] = [];
  private undone = 0;
  private strokes = 0;

  private readonly handlers: Handlers = {
    status: () => ({
      installed: true,
      running: this.running,
      version: "0.0.0-mock",
      screen: !this.running ? "closed" : this.doc ? "canvas" : "home",
      document: this.doc?.name ?? null,
      dialog: null,
    }),
    launch: () => {
      this.running = true;
      return this.handlers.status({});
    },
    answer_dialog: () => {
      throw new ToolError("NOT_FOUND", "Fresco has no dialog open.");
    },
    list_recent: () => this.recent.map(({ name }) => ({ name })),
    create_document: ({ width, height }) => this.open({ name: `Untitled - ${this.recent.length + 1}`, width, height, unsavedChanges: false }),
    open_recent: ({ name }) => {
      const doc = this.recent.find((d) => d.name === name);
      if (!doc) throw new ToolError("NOT_FOUND", `No recent document is called "${name}".`);
      return this.open(doc);
    },
    open_file: ({ path }) => this.open({ name: path, width: 100, height: 100, unsavedChanges: false }),
    document_info: () => this.need(),
    save_document: () => {
      this.need().unsavedChanges = false;
      return { name: this.need().name };
    },
    close_document: () => {
      const { name } = this.need();
      this.doc = undefined;
      return { name };
    },
    export_document: ({ path }) => {
      this.need();
      writeFileSync(path, "mock");
      return { path, bytes: 4 };
    },
    view_canvas: () => {
      this.need();
      return { png: PIXEL, width: 1, height: 1 };
    },
    place_image: () => {
      this.need();
      this.addLayer("Image layer");
      return { layers: this.handlers.list_layers({}) };
    },
    list_brushes: ({ category }) => {
      this.need();
      return category ? { brushes: ["Hard round", "Soft round"] } : { categories: ["Basic", "Ink"] };
    },
    select_brush: ({ tool }) => {
      this.need();
      return { tool, size: 10 };
    },
    set_brush_size: ({ size }) => {
      this.need();
      return { size: Math.round(size) };
    },
    set_color: (color) => {
      this.need();
      return color;
    },
    draw: ({ strokes }) => {
      const doc = this.need();
      for (const p of strokes.flat()) {
        if (p.x > doc.width || p.y > doc.height) throw new ToolError("VALIDATION_ERROR", `Point ${p.x}, ${p.y} is outside the ${doc.width} x ${doc.height} document.`);
      }
      doc.unsavedChanges = true;
      this.strokes += strokes.length;
      return { strokes: strokes.length };
    },
    fill: (point) => {
      this.need().unsavedChanges = true;
      return point;
    },
    history: ({ direction, steps }) => {
      this.need();
      const n = Math.min(steps, direction === "undo" ? this.strokes : this.undone);
      this.strokes += direction === "undo" ? -n : n;
      this.undone += direction === "undo" ? n : -n;
      return { steps: n };
    },
    list_layers: () => {
      this.need();
      return this.layers.map(({ name }, i) => ({ index: i + 1, name }));
    },
    add_layer: () => {
      this.need();
      this.addLayer("Layer");
      return this.handlers.list_layers({});
    },
    set_layer: ({ index, opacity, blendMode }) => {
      const layer = this.layer(index);
      layer.opacity = opacity ?? layer.opacity;
      layer.blendMode = blendMode ?? layer.blendMode;
      return { index, opacity: layer.opacity, blendMode: layer.blendMode };
    },
    layer_action: ({ index, action }) => {
      const layer = this.layer(index);
      if (action === "duplicate") this.layers.splice(index - 1, 0, { ...layer });
      if (action === "delete" || action === "merge_down") this.layers.splice(index - 1, 1);
      return this.handlers.list_layers({});
    },
  };

  async run<O extends Operation>(op: O, args: Operations[O]["args"]): Promise<Operations[O]["result"]> {
    if (!this.running && op !== "status" && op !== "launch") throw new ToolError("APP_NOT_RUNNING", "Fresco is not running. Call launch_fresco.");
    return this.handlers[op](args);
  }

  private open(doc: DocumentInfo): DocumentInfo {
    if (this.doc) throw new ToolError("NOT_AVAILABLE", "A document is open. Use close_document first.");
    if (!this.recent.includes(doc)) this.recent.unshift(doc);
    this.doc = doc;
    this.layers = [];
    this.addLayer("Background");
    this.addLayer("Layer");
    return doc;
  }
  private need(): DocumentInfo {
    if (!this.doc) throw new ToolError("NO_DOCUMENT", "No document is open in Fresco.");
    return this.doc;
  }
  private layer(index: number): MockLayer {
    this.need();
    const layer = this.layers[index - 1];
    if (!layer) throw new ToolError("NOT_FOUND", `There is no layer ${index}.`);
    return layer;
  }
  private addLayer(name: string): void {
    this.layers.unshift({ name, opacity: 100, blendMode: "Normal" });
  }
}
