import { ToolError } from "../utils/errors.js";
import type { Dialog } from "./adapter.js";
import type { Control, Helper } from "./helper.js";

export type Match = string | ((c: Control) => boolean);

const KEY = { backspace: 8, enter: 13, escape: 27, control: 0x11 } as const;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const matcher = (m: Match) => (typeof m === "string" ? (c: Control) => c.id === m : m);

/** Works Fresco's window: find controls, press them, and wait until the window shows the effect. */
export class Ui {
  constructor(
    private readonly helper: Helper,
    private readonly signal: AbortSignal,
    private readonly pace = 1,
  ) {}

  async pause(ms: number): Promise<void> {
    this.check();
    await sleep(ms * this.pace);
    this.check();
  }

  request<T>(op: string, args: object = {}): Promise<T> {
    this.check();
    return this.helper.request<T>(op, args);
  }

  async controls(): Promise<Control[]> {
    return (await this.request<{ elements: Control[] }>("snapshot")).elements;
  }

  async find(m: Match): Promise<Control | undefined> {
    return (await this.controls()).find(matcher(m));
  }

  async waitFor(m: Match, what: string, ms = 6000): Promise<Control> {
    const c = await this.waitForMaybe(m, ms);
    if (!c) throw new ToolError("NOT_AVAILABLE", `Fresco did not show ${what}. Look at the Fresco window, then try again.`);
    return c;
  }

  async waitForMaybe(m: Match, ms: number): Promise<Control | undefined> {
    for (let waited = 0; ; waited += 200) {
      const c = await this.find(m);
      if (c || waited >= ms) return c;
      await this.pause(200);
    }
  }

  async press(m: Match, what: string): Promise<void> {
    const c = await this.waitFor(m, what);
    if (!c.enabled) throw new ToolError("NOT_AVAILABLE", `Fresco has ${what} disabled right now.`);
    await this.invoke(c);
  }

  /** Presses a control. Panels slide in, so a control that moved is looked up again. */
  async invoke(c: Control): Promise<void> {
    for (let i = 0; ; i++) {
      try {
        await this.request("invoke", c);
        return;
      } catch (err) {
        if (i >= 4 || !(err instanceof ToolError) || err.code !== "NOT_FOUND") throw err;
        await this.pause(200);
        c = (await this.find((n) => n.id === c.id && n.type === c.type && n.name === c.name)) ?? c;
      }
    }
  }

  /** Closes the first-use tips Fresco lays over the canvas. They only explain a feature. */
  async closeTips(controls: Control[]): Promise<void> {
    for (let i = 0; i < 5 && controls.some((c) => c.id === "_lessonTitle"); i++) {
      const next = controls.find((c) => c.id === "_nextButton");
      if (!next) return;
      await this.invoke(next);
      await this.pause(400);
      controls = await this.controls();
    }
  }

  async click(c: Control): Promise<void> {
    await this.request("click", { x: Math.round(c.x + c.width / 2), y: Math.round(c.y + c.height / 2) });
  }

  key(name: keyof typeof KEY): Promise<unknown> {
    return this.request("keys", { keys: [KEY[name]] });
  }

  /** Ctrl+0: shows the whole document, centered and not rotated. */
  resetView(): Promise<unknown> {
    return this.request("keys", { keys: [KEY.control, 0x30] });
  }

  /** Presses a button until its panel shows. The first press after a panel closes is sometimes lost. */
  async open(button: Match, shows: Match, what: string, how: "press" | "click" = "press"): Promise<Control> {
    for (let i = 0; i < 3; i++) {
      const there = await this.find(shows);
      if (there) return there;
      const b = await this.waitFor(button, what);
      if (how === "click") await this.click(b);
      else await this.invoke(b);
      const shown = await this.waitForMaybe(shows, 1600);
      if (shown) return shown;
    }
    throw new ToolError("NOT_AVAILABLE", `Fresco did not open ${what}.`);
  }

  /** Closes popups with Escape, until `gone` no longer shows. */
  async dismiss(gone: Match): Promise<void> {
    for (let i = 0; i < 4 && (await this.find(gone)); i++) {
      await this.key("escape");
      await this.pause(300);
    }
  }

  /** Types a number into Fresco's number pad. Typing without the pad would trigger Fresco's shortcuts. */
  async enterNumber(field: Match, value: number, what: string): Promise<void> {
    // The pad itself is recognized by a key: its value is not there while it is empty.
    const pad = "ATHNumPadZeroKey";
    const read = async () => (await this.find("_keypadCurrentValue"))?.name ?? "";
    for (let i = 0; i < 3; i++) {
      await this.open(field, pad, what, "click");
      await this.pause(150);
      for (let k = (await read()).length; k > 0; k--) await this.key("backspace");
      if (!(await this.find(pad))) continue;
      await this.request("text", { text: String(value) });
      await this.pause(150);
      const now = await read();
      await this.dismiss(pad);
      if (now === String(value)) return;
    }
    throw new ToolError("APP_ERROR", `Fresco did not accept ${value} for ${what}.`);
  }

  /** Reads a slider, after moving it if `to` is given. Panels slide in, so a slider that moved is looked up again. */
  async setRange(id: string, to?: number): Promise<{ value: number; min: number; max: number }> {
    for (let i = 0; ; i++) {
      const c = await this.waitFor(id, "the slider");
      try {
        return await this.request("setrange", { ...c, to });
      } catch (err) {
        if (i >= 4 || !(err instanceof ToolError) || err.code !== "NOT_FOUND") throw err;
        await this.pause(200);
      }
    }
  }

  dialog(controls: Control[]): Dialog | null {
    const title = controls.find((c) => c.id === "DialogTitleText");
    if (!title) return null;
    const box = controls.find((c) => c.id === "ContentScrollViewer");
    const inside = (c: Control) => !box || (c.x >= box.x && c.y >= box.y && c.y < box.y + box.height && c.x < box.x + box.width);
    return {
      title: title.name,
      text: controls.filter((c) => c.type === "Text" && c.id === "" && inside(c)).map((c) => c.name).join(" "),
      buttons: controls.filter((c) => DIALOG_BUTTONS.includes(c.id)).map((c) => c.name),
    };
  }

  private check(): void {
    if (this.signal.aborted) throw new ToolError("BRIDGE_TIMEOUT", "Stopped, because the time limit was reached.");
  }
}

export const DIALOG_BUTTONS = ["PrimaryButton", "SecondaryButton", "CloseButton"];
