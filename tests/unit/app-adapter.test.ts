import { describe, expect, it } from "vitest";
import { FrescoAdapter } from "../../src/fresco/app-adapter.js";
import { ToolError } from "../../src/utils/errors.js";
import { control, FakeFresco } from "../helpers/fake-fresco.js";

const signal = new AbortController().signal;

const canvas = (title = "Sketch", unsaved = false) => {
  const f = new FakeFresco([
    control("GEMUndoButton", { x: 2064, y: 49, width: 60, height: 60 }),
    control("GEMToolbarPixelBrush", { x: 6, y: 132, width: 60, height: 60, selected: true }),
    control("GEMLayersShowAllButton", { x: 2493, y: 132, width: 61, height: 60 }),
    control("GEMSettingsButton", { x: 2424, y: 49, width: 61, height: 60 }),
    control("_headerLabel", { name: title, x: 1000, y: 60, width: 1, height: 1 }),
    control("_scaleIndicatorContainerButton", { x: 1486, y: 59, width: 81, height: 36 }),
    control("_scaleIndicator", { name: "93%", x: 1510, y: 65, width: 32, height: 25 }),
  ]);
  if (unsaved) f.controls.push(control("_star", { name: "*", x: 1419, y: 59, width: 15, height: 30 }));
  f.onInvoke.GEMSettingsButton = () => f.controls.push(control("_currentDimensionsValueLabel", { name: "1200 x 800 px", x: 2145, y: 334, width: 138, height: 27 }));
  let typed = "";
  // As in Fresco, the pad's value is not there while it is empty.
  const showPad = () => {
    f.remove("_keypadCurrentValue");
    if (typed) f.controls.push(control("_keypadCurrentValue", { name: typed, x: 1422, y: 154, width: 34, height: 53 }));
  };
  const padOpen = () => f.controls.some((c) => c.id === "ATHNumPadZeroKey");
  for (const id of ["_scaleIndicatorContainerButton", "_scaleIndicator"]) {
    f.onInvoke[id] = () => {
      typed = "93";
      f.controls.push(control("ATHNumPadZeroKey", { x: 1413, y: 457, width: 150, height: 70 }));
      showPad();
    };
  }
  f.onRequest = (op, args) => {
    if (op === "keys" && args.keys[0] === 8) typed = typed.slice(0, -1);
    if (op === "text") typed += args.text;
    if (padOpen()) showPad();
    if (op === "keys" && args.keys[0] === 27) {
      if (padOpen()) f.controls.find((c) => c.id === "_scaleIndicator")!.name = `${typed}%`;
      f.remove("ATHNumPadZeroKey");
      f.remove("_keypadCurrentValue");
      f.remove("_currentDimensionsValueLabel");
    }
    return {};
  };
  return f;
};

const run = (f: FakeFresco) => new FrescoAdapter(f, 0);

describe("FrescoAdapter", () => {
  it("reads the screen, the document name without marks, and its size", async () => {
    expect(await run(canvas("‎Sketch 1", true)).run("status", {}, signal)).toMatchObject({ screen: "canvas", document: "Sketch 1", dialog: null });
    expect(await run(canvas("‎Sketch 1", true)).run("document_info", {}, signal)).toEqual({ name: "Sketch 1", width: 1200, height: 800, unsavedChanges: true });
  });

  it("does nothing while a dialog waits, and answers it on request", async () => {
    const f = canvas();
    f.controls.push(control("DialogTitleText", { name: "Change your power plan" }), control("PrimaryButton", { name: "OK" }), control("SecondaryButton", { name: "Cancel" }));
    f.onInvoke.SecondaryButton = () => f.remove("DialogTitleText");
    await expect(run(f).run("add_layer", {}, signal)).rejects.toMatchObject({ code: "DIALOG_OPEN", details: { buttons: ["OK", "Cancel"] } });
    expect(f.ops("invoke")).toEqual([]);
    await expect(run(f).run("answer_dialog", { button: "Yes" }, signal)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await run(f).run("answer_dialog", { button: "cancel" }, signal)).toMatchObject({ dialog: null });
  });

  it("brings Fresco up before it reads any positions", async () => {
    const f = canvas();
    await run(f).run("document_info", {}, signal);
    expect(f.requests[0]!.op).toBe("show");
  });

  it("closes a first-use tip before it works", async () => {
    const f = canvas();
    f.controls.push(control("_lessonTitle"), control("_nextButton", { name: "OK" }));
    f.onInvoke._nextButton = () => f.remove("_lessonTitle");
    await run(f).run("document_info", {}, signal);
    expect(f.ops("invoke")[0].id).toBe("_nextButton");
  });

  it("follows a button that moves while its panel slides in", async () => {
    const f = canvas();
    const answer = f.onRequest;
    let missed = 0;
    f.onRequest = (op, args) => {
      if (op === "invoke" && args.id === "GEMSettingsButton" && missed++ < 2) throw new ToolError("NOT_FOUND", "moved");
      return answer(op, args);
    };
    expect((await run(f).run("document_info", {}, signal)).width).toBe(1200);
    expect(missed).toBe(3);
  });

  describe("layer actions", () => {
    const withLayers = (entries: string[]) => {
      const f = canvas();
      const layer = (y: number) => control("", { type: "ListItem", name: "Layer", x: 2344, y, width: 120, height: 108 });
      f.controls.push(control("GEMUILayerGroupViewCollection", { x: 2344, y: 713, width: 120, height: 216 }), layer(713), layer(821), control("GEMLayerMoreButton", { x: 2493, y: 926 }));
      const menu = ["GEMLayerMoreMenuAddLayerButton", ...entries];
      f.onInvoke.GEMLayerMoreButton = () => f.controls.push(...menu.map((id, i) => control(id, { type: "ListItem", x: 100, y: 300 + i * 60 })));
      const answer = f.onRequest;
      f.onRequest = (op, args) => {
        if (op === "keys" && args.keys[0] === 27) menu.forEach((id) => f.remove(id));
        return answer(op, args);
      };
      return f;
    };
    const pressed = (f: FakeFresco) => f.ops("invoke").map((c) => c.id);

    it("leaves a layer alone that already is as asked", async () => {
      const f = withLayers(["GEMLayerMoreMenuUnlockButton"]);
      expect(await run(f).run("layer_action", { index: 1, action: "lock" }, signal)).toHaveLength(2);
      expect(pressed(f)).toEqual(["GEMLayerMoreButton"]);
      await run(f).run("layer_action", { index: 1, action: "unlock" }, signal);
      expect(pressed(f)).toContain("GEMLayerMoreMenuUnlockButton");
    });

    it("does not report a merge that did not happen", async () => {
      const f = withLayers(["GEMLayerMoreMenuMergeButton"]);
      await expect(run(f).run("layer_action", { index: 1, action: "merge_down" }, signal)).rejects.toMatchObject({ code: "APP_ERROR" });
      await expect(run(f).run("layer_action", { index: 1, action: "add_mask" }, signal)).rejects.toMatchObject({ code: "NOT_AVAILABLE" });
      await expect(run(f).run("layer_action", { index: 3, action: "hide" }, signal)).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
  });

  it("sets a zoom that clears the panels and draws where the document is", async () => {
    const f = canvas();
    await run(f).run("draw", { strokes: [[{ x: 600, y: 400, pressure: 0.5 }]] }, signal);
    const zoom = Number(f.controls.find((c) => c.id === "_scaleIndicator")!.name.replace("%", ""));
    expect(zoom).toBeGreaterThan(100);
    // The document's center is the center of Fresco's view.
    expect(f.ops("stroke")[0].points.slice(0, 3)).toEqual([1280, 785, 512]);
  });

  it("does not touch the canvas when it is somewhere else", async () => {
    const f = canvas();
    f.shifted = true;
    await expect(run(f).run("draw", { strokes: [[{ x: 1, y: 1, pressure: 1 }]] }, signal)).rejects.toMatchObject({ code: "APP_ERROR" });
    expect(f.ops("stroke")).toEqual([]);
  });

  it("refuses to draw outside the document or without a brush", async () => {
    await expect(run(canvas()).run("draw", { strokes: [[{ x: 1201, y: 0, pressure: 1 }]] }, signal)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const f = canvas();
    f.controls.find((c) => c.id === "GEMToolbarPixelBrush")!.selected = false;
    await expect(run(f).run("draw", { strokes: [[{ x: 1, y: 1, pressure: 1 }]] }, signal)).rejects.toMatchObject({ code: "NOT_AVAILABLE" });
    expect(f.ops("stroke")).toEqual([]);
  });

  it("never types when the number pad is not open", async () => {
    const f = canvas();
    f.onInvoke = { GEMSettingsButton: f.onInvoke.GEMSettingsButton! };
    await expect(run(f).run("draw", { strokes: [[{ x: 1, y: 1, pressure: 1 }]] }, signal)).rejects.toMatchObject({ code: "NOT_AVAILABLE" });
    expect(f.ops("text")).toEqual([]);
  });

  it("explains which screen is needed", async () => {
    await expect(run(canvas()).run("create_document", { width: 100, height: 100 }, signal)).rejects.toMatchObject({ code: "NOT_AVAILABLE" });
    await expect(run(new FakeFresco([control("ATHHomeMenuCreateButton")])).run("list_layers", {}, signal)).rejects.toMatchObject({ code: "NO_DOCUMENT" });
  });

  it("lists recent documents by name", async () => {
    const f = new FakeFresco([
      control("ATHHomeMenuCreateButton"),
      control("", { type: "ListItem", name: "‎Boat.psdc‎2026-12-29, 6:05 PM" }),
      control("", { type: "ListItem", name: "Square2100,2100Pixels72PPI" }),
    ]);
    expect(await run(f).run("list_recent", {}, signal)).toEqual([{ name: "Boat" }]);
  });

  it("stops when the call is aborted", async () => {
    const abort = new AbortController();
    abort.abort();
    await expect(run(canvas()).run("add_layer", {}, abort.signal)).rejects.toMatchObject({ code: "BRIDGE_TIMEOUT" });
  });
});
