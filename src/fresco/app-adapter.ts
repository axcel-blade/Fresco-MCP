import { randomUUID } from "node:crypto";
import { existsSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { ToolError } from "../utils/errors.js";
import { LAYER_ACTIONS, TOOLS, type AppAdapter, type BrushTool, type DocumentInfo, type Layer, type LayerAction, type Operation, type Operations, type Status } from "./adapter.js";
import { canvasRect, clearZoom, toPenInput, type Rect } from "./canvas.js";
import type { Control, Helper } from "./helper.js";
import { DIALOG_BUTTONS, Ui } from "./ui.js";

type Handlers = { [O in Operation]: (ui: Ui, args: Operations[O]["args"]) => Promise<Operations[O]["result"]> };

const STEP_MS = 5;
/** Longest pen movement in one call, in samples: about 30 seconds. */
const MAX_SAMPLES = 6000;
/** Operations that make sense while a dialog is open or on any screen. */
const ANYTIME: Operation[] = ["status", "launch", "answer_dialog"];

const OPPOSITE: Partial<Record<LayerAction, LayerAction>> = { hide: "show", show: "hide", lock: "unlock", unlock: "lock" };

const byId = (controls: Control[], id: string) => controls.find((c) => c.id === id);
/** Fresco puts direction marks in dates, which nobody would type. */
export const plain = (s: string) => s.replace(/[\u200e\u200f]/g, "").trim();
const same = (a: string, b: string) => plain(a).toLowerCase() === plain(b).toLowerCase();

/** The real Fresco, through its window. Fresco has no scripting interface. */
export class FrescoAdapter implements AppAdapter {
  readonly source = "fresco";

  constructor(
    private readonly helper: Helper,
    private readonly pace = 1,
  ) {}

  async run<O extends Operation>(op: O, args: Operations[O]["args"], signal: AbortSignal): Promise<Operations[O]["result"]> {
    const ui = new Ui(this.helper, signal, this.pace);
    if (!ANYTIME.includes(op)) {
      await ui.request("show");
      const controls = await ui.controls();
      const dialog = ui.dialog(controls);
      if (dialog) throw new ToolError("DIALOG_OPEN", `Fresco is waiting for an answer: "${dialog.title}". Ask the user, then use answer_dialog.`, dialog);
      await ui.closeTips(controls);
    }
    return this.handlers[op](ui, args);
  }

  close(): void {
    this.helper.close();
  }

  private readonly handlers: Handlers = {
    status: (ui) => this.status(ui),

    launch: async (ui) => {
      await ui.request("launch");
      await ui.waitForMaybe((c) => c.id === "ATHHomeMenuCreateButton" || c.id === "GEMUndoButton" || c.id === "DialogTitleText", 30000);
      return this.status(ui);
    },

    answer_dialog: async (ui, { button }) => {
      const controls = await ui.controls();
      const dialog = ui.dialog(controls);
      if (!dialog) throw new ToolError("NOT_FOUND", "Fresco has no dialog open.");
      const b = controls.find((c) => DIALOG_BUTTONS.includes(c.id) && same(c.name, button));
      if (!b) throw new ToolError("NOT_FOUND", `The dialog has no "${button}" button. It has: ${dialog.buttons.join(", ")}.`);
      await ui.invoke(b);
      await ui.pause(700);
      return this.status(ui);
    },

    list_recent: async (ui) => {
      await this.needHome(ui);
      return (await this.recent(ui)).map(({ name }) => ({ name }));
    },

    create_document: async (ui, { width, height }) => {
      await this.needHome(ui);
      const form = "GEMFormatEditorCreateDocumentButton";
      await ui.open("ATHHomeMenuCreateButton", "_savedTabedButton", "the Create new panel");
      await ui.pause(500);
      // The panel's first tile is "Custom size". The home screen has the same tile behind the panel.
      const panel = await ui.waitFor("_formatsContainer", "the size list");
      const tile = (await ui.controls()).find((c) => c.type === "ListItem" && c.x >= panel.x && c.y >= panel.y && c.x < panel.x + panel.width);
      if (!tile) throw new ToolError("NOT_AVAILABLE", "Fresco did not list its document sizes.");
      await ui.invoke(tile);
      await ui.waitFor(form, "the new document form");
      await ui.pause(400);
      await ui.enterNumber("GEMFormatEditorWidthTextField", width, "the width");
      await ui.enterNumber("GEMFormatEditorHeightTextField", height, "the height");
      await ui.press(form, "Create document");
      return this.arrive(ui, { width, height });
    },

    open_recent: async (ui, { name }) => {
      await this.needHome(ui);
      const items = await this.recent(ui);
      const found = items.filter((d) => same(d.name, name));
      if (found.length !== 1) throw new ToolError("NOT_FOUND", found.length ? `${found.length} recent documents have that name.` : `No recent document is called "${name}". Use list_recent_documents.`);
      await ui.invoke(found[0]!.control);
      return this.arrive(ui);
    },

    open_file: async (ui, { path }) => {
      await this.needHome(ui);
      await ui.press("ATHHomeMenuImportButton", "Import and open");
      await ui.request("filedialog", { path });
      return this.arrive(ui);
    },

    document_info: (ui) => this.documentInfo(ui),

    save_document: async (ui) => {
      const name = await this.needCanvas(ui);
      await ui.open("_arrowContainer", "_saveNowButton", "the document menu");
      await ui.press("_saveNowButton", "Save now");
      await ui.pause(800);
      await ui.dismiss("_saveNowButton");
      for (let i = 0; i < 20; i++) {
        if (!(await ui.find("_star"))) return { name };
        await ui.pause(300);
      }
      throw new ToolError("APP_ERROR", "Fresco still shows unsaved changes. Its cloud may be unreachable.");
    },

    close_document: async (ui) => {
      const name = await this.needCanvas(ui);
      await ui.press("GEMHomeButton", "the Home button");
      // Fresco saves on the way out.
      await ui.waitFor((c) => c.id === "ATHHomeMenuCreateButton" || c.id === "DialogTitleText", "its home screen", 30000);
      return { name };
    },

    export_document: async (ui, { path, format }) => {
      await this.needCanvas(ui);
      // Exported under a new name first, so that Fresco never asks to replace a file.
      const temp = join(dirname(path), `fresco-${randomUUID().slice(0, 8)}${extname(path)}`);
      await ui.open("GEMShareButton", "_publishAndExportHeaderButton", "the Share menu");
      await ui.press("_publishAndExportHeaderButton", "Publish and export");
      try {
        await ui.press("GEMShareViewExportAsButton", "Export as");
        const label = await ui.waitFor("GEMShareExportAsFileFormatLabel", "the export formats");
        await ui.pause(300);
        const list = (await ui.controls()).find((c) => c.id === "DropdownButton" && Math.abs(c.y - label.y) < c.height);
        if (!list) throw new ToolError("NOT_AVAILABLE", "Fresco did not show its export formats.");
        if (!same(list.name, format)) {
          await ui.invoke(list);
          await ui.press((c) => c.type === "ListItem" && same(c.name, format), `the ${format.toUpperCase()} format`);
          await ui.pause(400);
        }
        await ui.press("_exportButton", "Export");
        await ui.request("filedialog", { path: temp });
        const bytes = await this.waitForFile(ui, temp);
        rmSync(path, { force: true });
        renameSync(temp, path);
        return { path, bytes };
      } finally {
        await ui.press("GEMShareViewTopBarDoneButton", "Done").catch(() => undefined);
      }
    },

    view_canvas: async (ui, { maxSize }) => {
      const { canvas } = await this.showCanvas(ui);
      const region = { x: Math.round(canvas.x), y: Math.round(canvas.y), width: Math.round(canvas.width), height: Math.round(canvas.height) };
      return ui.request("capture", { region, maxSize });
    },

    place_image: async (ui, { path }) => {
      await this.needCanvas(ui);
      await ui.open("GEMToolbarImage", "GEMImagePickerFilesButton", "Place image");
      await ui.press("GEMImagePickerFilesButton", "Files");
      await ui.request("filedialog", { path });
      await ui.pause(1000);
      await ui.waitFor("GEMDoneButton", "the placed image", 15000);
      await ui.press("GEMDoneButton", "Done");
      await ui.waitFor("GEMLayerAddButton", "the canvas");
      await ui.pause(400);
      return { layers: await this.layers(ui) };
    },

    list_brushes: async (ui, { tool, category }) => {
      await this.needCanvas(ui);
      await this.openBrushes(ui, tool);
      try {
        if (!category) return { categories: (await this.listItems(ui, "_collectionsListView")).map((c) => c.label) };
        await this.openCategory(ui, category);
        return { brushes: (await this.listItems(ui, "_brushListView")).map((c) => c.label) };
      } finally {
        await ui.dismiss("GEMHeaderBar");
      }
    },

    select_brush: async (ui, { tool, category, brush }) => {
      await this.needCanvas(ui);
      if (brush) {
        await this.openBrushes(ui, tool);
        try {
          await this.openCategory(ui, category!);
          const items = await this.listItems(ui, "_brushListView");
          const item = items.find((c) => same(c.label, brush));
          if (!item) throw new ToolError("NOT_FOUND", `No brush called "${brush}" in ${category}. It has: ${items.map((c) => c.label).join(", ")}.`);
          await ui.invoke(item.control);
          await ui.pause(400);
        } finally {
          await ui.dismiss("GEMHeaderBar");
        }
      } else {
        const b = await ui.waitFor(TOOLS[tool], tool);
        if (!b.selected) await ui.invoke(b);
        await ui.pause(400);
      }
      const controls = await ui.controls();
      if (!byId(controls, TOOLS[tool])?.selected) throw new ToolError("APP_ERROR", "Fresco did not switch to that tool.");
      const size = Number(byId(controls, "_sizeText")?.name);
      return { tool, size: Number.isFinite(size) ? size : null };
    },

    set_brush_size: async (ui, { size }) => {
      await this.needCanvas(ui);
      await ui.open("_bSizeButton", "_valueSlider", "the brush size slider");
      try {
        // The slider is not linear, so search for the position that shows the size.
        const read = async () => {
          await ui.pause(80);
          return Number((await ui.find("_valueTextLabel"))?.name.match(/[\d.]+$/)?.[0]);
        };
        let { min: low, max: high } = await ui.setRange("_valueSlider");
        let best = NaN;
        let bestAt = low;
        for (let i = 0; i < 14 && best !== size; i++) {
          const at = i === 0 ? high : i === 1 ? low : (low + high) / 2;
          await ui.setRange("_valueSlider", at);
          const now = await read();
          if (!Number.isFinite(now)) throw new ToolError("APP_ERROR", "Fresco did not show the brush size.");
          if (Number.isNaN(best) || Math.abs(now - size) < Math.abs(best - size)) [best, bestAt] = [now, at];
          if (i > 1) {
            if (now < size) low = at;
            else high = at;
          }
        }
        await ui.setRange("_valueSlider", bestAt);
        return { size: await read() };
      } finally {
        await ui.dismiss("_valueSlider");
      }
    },

    set_color: async (ui, color) => {
      await this.needCanvas(ui);
      await ui.open("_colorWellButtonPrimary", "GEMColorPickerHSBSlider", "the color panel", "click");
      try {
        if (!(await ui.find("ColorSpaceHue"))) {
          await ui.pause(300);
          await ui.open("GEMColorPickerHSBSlider", "ColorSpaceHue", "the HSB sliders", "click");
        }
        // Brightness first: hue and saturation do not hold on pure black.
        for (const [id, to] of [["ColorSpaceBrightness", color.brightness / 100], ["ColorSpaceSaturation", color.saturation / 100], ["ColorSpaceHue", color.hue / 360]] as const) {
          await ui.setRange(id, to);
          await ui.pause(100);
        }
        const controls = await ui.controls();
        const read = (id: string) => Number(byId(controls, id)?.value);
        const now = { hue: read("_firstColorComponentTextField"), saturation: read("_secondColorComponentTextField"), brightness: read("_thirdColorComponentTextField") };
        if (Math.abs(now.brightness - color.brightness) > 1 || Math.abs(now.saturation - color.saturation) > 1) {
          throw new ToolError("APP_ERROR", "Fresco did not take the color.", now);
        }
        return now;
      } finally {
        await ui.dismiss("GEMColorPickerHSBSlider");
      }
    },

    draw: async (ui, { strokes }) => {
      const { canvas, zoom, controls, doc } = await this.showCanvas(ui);
      if (!Object.values(TOOLS).some((id) => byId(controls, id)?.selected)) {
        throw new ToolError("NOT_AVAILABLE", "No brush is selected in Fresco. Use select_brush first.");
      }
      for (const p of strokes.flat()) this.needInside(p, doc);
      const input = strokes.map((s) => toPenInput(s, canvas, zoom));
      const samples = input.reduce((n, s) => n + s.length / 3, 0);
      if (samples > MAX_SAMPLES) throw new ToolError("VALIDATION_ERROR", `That is too much drawing for one call (${samples} of ${MAX_SAMPLES} pen samples). Split it.`);
      for (const [i, points] of input.entries()) {
        try {
          await ui.request("stroke", { points, stepMs: STEP_MS });
        } catch (err) {
          if (err instanceof ToolError) throw new ToolError(err.code, `Stroke ${i + 1} of ${input.length}: ${err.message}`);
          throw err;
        }
        await ui.pause(60);
      }
      await ui.pause(250);
      return { strokes: strokes.length };
    },

    fill: async (ui, point) => {
      await this.needCanvas(ui);
      await ui.press("GEMToolbarPaintBucket", "the Fill tool");
      await ui.pause(400);
      const { canvas, zoom, doc } = await this.showCanvas(ui);
      this.needInside(point, doc);
      await ui.request("click", { x: Math.round(canvas.x + (point.x * zoom) / 100), y: Math.round(canvas.y + (point.y * zoom) / 100) });
      await ui.pause(600);
      await ui.closeTips(await ui.controls());
      return point;
    },

    history: async (ui, { direction, steps }) => {
      await this.needCanvas(ui);
      for (let i = 0; i < steps; i++) {
        const b = await ui.waitFor(direction === "undo" ? "GEMUndoButton" : "GEMRedoButton", direction);
        if (!b.enabled) return { steps: i };
        await ui.invoke(b);
        await ui.pause(250);
      }
      return { steps };
    },

    list_layers: async (ui) => {
      await this.needCanvas(ui);
      return this.layers(ui);
    },

    add_layer: async (ui) => {
      await this.needCanvas(ui);
      const before = (await this.layers(ui)).length;
      await ui.press("GEMLayerAddButton", "Add layer");
      await ui.pause(600);
      const now = await this.layers(ui);
      if (now.length === before) throw new ToolError("APP_ERROR", "The layer list did not grow. It shows only the layers that fit in the window.");
      return now;
    },

    set_layer: async (ui, { index, opacity, blendMode }) => {
      await this.needCanvas(ui);
      await this.selectLayer(ui, index);
      await ui.open("GEMLayerPropertiesButton", "ATHBlendingOptionsOpacitySlider", "the layer properties");
      try {
        if (opacity !== undefined) await ui.setRange("ATHBlendingOptionsOpacitySlider", opacity);
        const modeButton = async () => {
          const controls = await ui.controls();
          const label = byId(controls, "GEMBlendingOptionsBlendModeHeader");
          return controls.find((c) => c.id === "DropdownButton" && label && c.y > label.y && c.y - label.y < c.height * 2);
        };
        if (blendMode) {
          const b = await modeButton();
          if (!b) throw new ToolError("NOT_AVAILABLE", "This layer has no blend mode.");
          if (!same(b.name, blendMode)) await this.pickBlendMode(ui, b, blendMode);
        }
        await ui.pause(300);
        const now = { index, opacity: Math.round(Number((await ui.find("ATHBlendingOptionsOpacitySlider"))?.value)), blendMode: (await modeButton())?.name ?? "" };
        if ((opacity !== undefined && now.opacity !== opacity) || (blendMode && !same(now.blendMode, blendMode))) {
          throw new ToolError("APP_ERROR", "Fresco did not take the layer settings.", now);
        }
        return now;
      } finally {
        if (await ui.find("ATHBlendingOptionsOpacitySlider")) await ui.press("GEMLayerPropertiesButton", "Layer properties");
      }
    },

    layer_action: async (ui, { index, action }) => {
      await this.needCanvas(ui);
      await this.selectLayer(ui, index);
      const before = (await this.layers(ui)).length;
      const menu = "GEMLayerMoreMenuAddLayerButton"; // the entry every layer has
      await ui.open("GEMLayerMoreButton", menu, "the layer actions");
      const entries = (await ui.controls()).filter((c) => c.type === "ListItem" && /^GEMLayers?MoreMenu/.test(c.id));
      const entry = entries.find((c) => c.id === LAYER_ACTIONS[action]);
      if (!entry?.enabled) {
        await ui.dismiss(menu);
        const opposite = OPPOSITE[action];
        if (!entry && opposite && entries.some((c) => c.id === LAYER_ACTIONS[opposite])) return this.layers(ui); // already so
        throw new ToolError("NOT_AVAILABLE", `Fresco does not offer "${action}" for layer ${index}. It offers: ${entries.map((c) => c.name).join(", ")}.`);
      }
      await ui.invoke(entry);
      await ui.pause(500);
      await ui.dismiss(menu);
      const change = action === "duplicate" ? 1 : action === "delete" || action === "merge_down" ? -1 : 0;
      let layers = await this.layers(ui);
      for (let i = 0; i < 10 && layers.length !== before + change; i++) {
        await ui.pause(300);
        layers = await this.layers(ui);
      }
      if (layers.length !== before + change) {
        throw new ToolError("APP_ERROR", `Fresco did not ${action.replace("_", " ")} layer ${index}. A hidden or locked layer below can prevent it.`, { layers });
      }
      return layers;
    },
  };

  private async status(ui: Ui): Promise<Status> {
    const s = await ui.request<{ installed: boolean; running: boolean; version: string | null }>("status");
    const none = { installed: s.installed, running: s.running, version: s.version, document: null, dialog: null };
    if (!s.running) return { ...none, screen: "closed" };
    const controls = await ui.controls();
    const canvas = byId(controls, "GEMUndoButton");
    return {
      ...none,
      screen: canvas ? "canvas" : byId(controls, "ATHHomeMenuCreateButton") ? "home" : "other",
      document: canvas ? plain(byId(controls, "_headerLabel")?.name ?? "") : null,
      dialog: ui.dialog(controls),
    };
  }

  /** Requires an open document, and returns its name. */
  private async needCanvas(ui: Ui): Promise<string> {
    const controls = await ui.controls();
    if (byId(controls, "_exitFullScreenButton")) throw new ToolError("NOT_AVAILABLE", "Fresco is in full screen view. Leave it first.");
    if (byId(controls, "GEMDoneButton")) throw new ToolError("NOT_AVAILABLE", "Fresco is in the middle of a transform. Finish or cancel it first.");
    if (!byId(controls, "GEMUndoButton")) throw new ToolError("NO_DOCUMENT", "No document is open in Fresco. Use create_document or open_recent_document.");
    return plain(byId(controls, "_headerLabel")?.name ?? "");
  }

  private async needHome(ui: Ui): Promise<void> {
    const controls = await ui.controls();
    if (byId(controls, "ATHHomeMenuCreateButton")) return;
    if (byId(controls, "GEMUndoButton")) throw new ToolError("NOT_AVAILABLE", "A document is open. Use close_document first; Fresco saves it.");
    await ui.waitFor("ATHHomeMenuCreateButton", "its home screen");
  }

  private needInside(p: { x: number; y: number }, doc: { width: number; height: number }): void {
    if (p.x < 0 || p.y < 0 || p.x > doc.width || p.y > doc.height) {
      throw new ToolError("VALIDATION_ERROR", `Point ${p.x}, ${p.y} is outside the ${doc.width} x ${doc.height} document.`);
    }
  }

  /** Waits for a document to open. */
  private async arrive(ui: Ui, size?: { width: number; height: number }): Promise<DocumentInfo> {
    await ui.waitFor((c) => c.id === "GEMUndoButton", "the document", 30000);
    await ui.pause(1500);
    const dialog = ui.dialog(await ui.controls());
    if (dialog) throw new ToolError("DIALOG_OPEN", `The document is open, and Fresco asks: "${dialog.title}". Ask the user, then use answer_dialog.`, dialog);
    const info = await this.documentInfo(ui);
    if (size && (info.width !== size.width || info.height !== size.height)) {
      throw new ToolError("APP_ERROR", `Fresco made the document ${info.width} x ${info.height} instead of ${size.width} x ${size.height}.`, info);
    }
    return info;
  }

  private async documentInfo(ui: Ui): Promise<DocumentInfo> {
    const name = await this.needCanvas(ui);
    const unsavedChanges = Boolean(await ui.find("_star"));
    const label = await ui.open("GEMSettingsButton", "_currentDimensionsValueLabel", "the settings");
    await ui.dismiss("_currentDimensionsValueLabel");
    const [, width, height] = plain(label.name).match(/^(\d+)\s*[x×]\s*(\d+)\s*px/i) ?? [];
    if (!width || !height) throw new ToolError("APP_ERROR", `This document's size is not in pixels: ${plain(label.name)}`);
    return { name, width: Number(width), height: Number(height), unsavedChanges };
  }

  /** Puts the whole document in view, clear of Fresco's panels, and works out where it is on the screen. */
  private async showCanvas(ui: Ui): Promise<{ canvas: Rect; zoom: number; doc: DocumentInfo; controls: Control[] }> {
    // Fresco keeps the old center when its window is resized, so the position is only known when maximized.
    if ((await ui.request<{ changed: boolean }>("maximize")).changed) await ui.pause(1200);
    const doc = await this.documentInfo(ui);
    const { view } = await ui.request<{ view: Rect }>("status");
    const controls = await ui.controls();
    const around = (c: Control | undefined, m: number): Rect[] => (c ? [{ x: c.x - m, y: c.y - m, width: c.width + 2 * m, height: c.height + 2 * m }] : []);
    const top = byId(controls, "GEMUndoButton")!;
    const bar = byId(controls, "GEMToolbarPixelBrush")!;
    const right = byId(controls, "GEMLayersShowAllButton")!;
    const obstacles: Rect[] = [
      { x: view.x, y: view.y, width: view.width, height: top.y + top.height + 10 - view.y },
      { x: view.x, y: view.y, width: bar.x + bar.width + 10 - view.x, height: view.height },
      { x: right.x - 10, y: view.y, width: view.width, height: view.height },
      ...around(byId(controls, "GEMToolbarOptionsView"), 10),
      ...around(byId(controls, "GEMUILayerGroupViewCollection"), 14),
      ...around(controls.find((c) => c.id === "_innerCircle"), 6),
    ];
    const zoom = clearZoom(view, doc, obstacles);
    if (zoom < 3) throw new ToolError("NOT_AVAILABLE", "There is no free room for the canvas. Enlarge the Fresco window, and move the touch shortcut to its side.");
    const shown = async () => Number((await ui.find("_scaleIndicator"))?.name.replace(/\D/g, ""));
    await ui.resetView();
    await ui.pause(350);
    if ((await shown()) !== zoom) {
      await ui.enterNumber("_scaleIndicatorContainerButton", zoom, "the zoom");
      await ui.pause(350);
      if ((await shown()) !== zoom) throw new ToolError("APP_ERROR", "Fresco did not take the zoom level.");
    }
    const canvas = canvasRect(view, doc, zoom);
    await this.checkPosition(ui, canvas);
    return { canvas, zoom, doc, controls };
  }

  /** Just outside the canvas, Fresco shows its plain background on every side. If not, the canvas is somewhere else. */
  private async checkPosition(ui: Ui, r: Rect): Promise<void> {
    const points: number[] = [];
    for (const f of [0.1, 0.5, 0.9]) {
      const x = Math.round(r.x + r.width * f);
      const y = Math.round(r.y + r.height * f);
      points.push(x, Math.round(r.y) - 4, x, Math.round(r.y + r.height) + 4, Math.round(r.x) - 4, y, Math.round(r.x + r.width) + 4, y);
    }
    for (let i = 0; i < 4; i++) {
      const { colors } = await ui.request<{ colors: number[] }>("pixels", { points });
      if (colors.every((c) => c === colors[0] && c !== -1)) return;
      await ui.pause(300);
    }
    throw new ToolError("APP_ERROR", "The canvas is not where it should be on the screen, so nothing was drawn. Close and reopen the document, then try again.");
  }

  private async recent(ui: Ui): Promise<{ name: string; control: Control }[]> {
    return (await ui.controls())
      .filter((c) => c.type === "ListItem" && /\.psdc/i.test(c.name))
      .map((control) => ({ name: plain(control.name.split(/\.psdc/i)[0]!), control }));
  }

  private async layers(ui: Ui): Promise<Layer[]> {
    return (await this.layerControls(ui)).map((c, i) => ({ index: i + 1, name: plain(c.name) }));
  }

  private async layerControls(ui: Ui): Promise<Control[]> {
    let controls = await ui.controls();
    if (!byId(controls, "GEMUILayerGroupViewCollection")) {
      await ui.open("GEMLayersShowAllButton", "GEMUILayerGroupViewCollection", "the layers");
      controls = await ui.controls();
    }
    const list = byId(controls, "GEMUILayerGroupViewCollection")!;
    return controls.filter((c) => c.type === "ListItem" && Math.abs(c.x - list.x) <= 40 && c.y >= list.y - 2 && c.y < list.y + list.height).sort((a, b) => a.y - b.y);
  }

  private async selectLayer(ui: Ui, index: number): Promise<void> {
    const layers = await this.layerControls(ui);
    const layer = layers[index - 1];
    if (!layer) throw new ToolError("NOT_FOUND", `There is no layer ${index}. Fresco shows ${layers.length}. Use list_layers.`);
    await ui.click(layer);
    await ui.pause(400);
  }

  /** The list scrolls, and shows only part of its entries. */
  private async pickBlendMode(ui: Ui, button: Control, mode: string): Promise<void> {
    await ui.invoke(button);
    await ui.pause(500);
    const seen = new Set<string>();
    for (const direction of [1, -1]) {
      for (let i = 0; i < 10; i++) {
        const items = (await ui.controls()).filter((c) => c.type === "ListItem" && Math.abs(c.x - button.x) < 20 && c.cls === "ListViewItem");
        const item = items.find((c) => same(c.name, mode));
        if (item) {
          await ui.invoke(item);
          await ui.pause(400);
          return;
        }
        const before = seen.size;
        for (const c of items) seen.add(c.name);
        const at = items[Math.floor(items.length / 2)];
        if (!at || (i > 0 && seen.size === before && direction === 1)) break;
        await ui.request("wheel", { x: Math.round(at.x + at.width / 2), y: Math.round(at.y + at.height / 2), notches: -2 * direction });
        await ui.pause(300);
      }
    }
    await ui.key("escape");
    throw new ToolError("NOT_FOUND", `Fresco has no blend mode "${mode}". Seen: ${[...seen].join(", ")}.`);
  }

  private async openBrushes(ui: Ui, tool: BrushTool): Promise<void> {
    const b = await ui.waitFor(TOOLS[tool], tool);
    if (!b.selected) {
      await ui.invoke(b);
      await ui.pause(500);
    }
    await ui.open(TOOLS[tool], "GEMHeaderBar", "the brush list");
    await ui.pause(400);
    // The panel remembers the category it was left in.
    const back = await ui.find("_brushListBackButton");
    if (back) await ui.invoke(back);
    await ui.waitFor("_collectionsListView", "the brush categories");
    await ui.pause(300);
  }

  private async openCategory(ui: Ui, category: string): Promise<void> {
    const items = await this.listItems(ui, "_collectionsListView");
    const item = items.find((c) => same(c.label, category));
    if (!item) throw new ToolError("NOT_FOUND", `No brush category "${category}". Fresco has: ${items.map((c) => c.label).join(", ")}.`);
    await ui.invoke(item.control);
    await ui.waitFor("_brushListView", "the brushes");
    await ui.pause(400);
  }

  /** The entries of a list. Categories carry their brush count in the name ("Ink 13"), which is left out. */
  private async listItems(ui: Ui, id: string): Promise<{ label: string; control: Control }[]> {
    const controls = await ui.controls();
    const list = byId(controls, id);
    if (!list) return [];
    return controls
      .filter((c) => c.type === "ListItem" && c.x >= list.x && c.x < list.x + list.width && c.y >= list.y - 2 && c.y < list.y + list.height)
      .map((control) => ({ label: plain(id === "_collectionsListView" ? control.name.replace(/\s\d+$/, "") : control.name), control }));
  }

  private async waitForFile(ui: Ui, path: string): Promise<number> {
    let last = -1;
    for (let i = 0; i < 100; i++) {
      const size = existsSync(path) ? statSync(path).size : 0;
      if (size > 0 && size === last) return size;
      last = size;
      await ui.pause(400);
    }
    throw new ToolError("APP_ERROR", "Fresco did not write the exported file.");
  }
}
