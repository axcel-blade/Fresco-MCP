import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { call, connect } from "../helpers/client.js";

describe("server", () => {
  let client: Client;
  let dir: string;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "fresco-mcp-"));
    client = await connect({ ALLOWED_PATHS: dir });
  });
  afterEach(async () => {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const open = async () => {
    await call(client, "launch_fresco");
    return call(client, "create_document", { width: 400, height: 300 });
  };

  it("describes and annotates every tool", async () => {
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(20);
    for (const tool of tools) {
      expect(tool.description, tool.name).toBeTruthy();
      expect(tool.annotations?.readOnlyHint, tool.name).toBeTypeOf("boolean");
    }
  });

  it("says what to do when Fresco is closed or has no document", async () => {
    expect((await call(client, "get_document")).error?.code).toBe("APP_NOT_RUNNING");
    await call(client, "launch_fresco");
    expect((await call(client, "draw_shape", { shape: { type: "line", x1: 0, y1: 0, x2: 1, y2: 1 } })).error?.code).toBe("NO_DOCUMENT");
  });

  it("draws, undoes and exports", async () => {
    expect(await open()).toMatchObject({ ok: true, source: "mock", data: { width: 400, height: 300 } });
    expect((await call(client, "set_color", { hex: "#ff0000" })).data).toEqual({ hue: 0, saturation: 100, brightness: 100 });
    expect((await call(client, "draw_strokes", { strokes: [[{ x: 1, y: 2 }, { x: 3, y: 4, pressure: 1 }]] })).data).toEqual({ strokes: 1 });
    expect((await call(client, "draw_shape", { shape: { type: "rectangle", x: 0, y: 0, width: 10, height: 10 } })).data).toEqual({ strokes: 4 });
    expect((await call(client, "draw_strokes", { strokes: [[{ x: 401, y: 0 }]] })).error?.code).toBe("VALIDATION_ERROR");
    expect((await call(client, "undo", { steps: 9 })).data).toEqual({ steps: 5 });
    expect((await call(client, "export_document", { path: "out/a.png" })).ok).toBe(true);
    expect(existsSync(join(dir, "out", "a.png"))).toBe(true);
    expect((await call(client, "export_document", { path: "out/a.png" })).error?.code).toBe("FILE_EXISTS");
    expect((await call(client, "export_document", { path: "out/a.gif" })).error?.code).toBe("VALIDATION_ERROR");
  });

  it("returns the canvas as a picture", async () => {
    await open();
    const result = await client.callTool({ name: "view_canvas", arguments: {} });
    expect((result.content as { type: string }[]).map((c) => c.type)).toEqual(["text", "image"]);
  });

  it("asks before it deletes or merges a layer or answers a dialog", async () => {
    await open();
    expect((await call(client, "add_layer")).data).toHaveLength(3);
    for (const action of ["delete", "merge_down"]) {
      expect((await call(client, "layer_action", { index: 1, action })).error?.code).toBe("CONFIRMATION_REQUIRED");
    }
    expect((await call(client, "layer_action", { index: 1, action: "delete", confirm: true })).data).toHaveLength(2);
    expect((await call(client, "answer_dialog", { button: "OK" })).error?.code).toBe("CONFIRMATION_REQUIRED");
  });

  it("needs a category with a brush", async () => {
    await open();
    expect((await call(client, "select_brush", { brush: "Hard round" })).error?.code).toBe("VALIDATION_ERROR");
  });

  it("serves resources and prompts", async () => {
    const { contents } = await client.readResource({ uri: "fresco://status" });
    expect(JSON.parse((contents[0] as { text: string }).text)).toMatchObject({ source: "mock", screen: "closed" });
    const { messages } = await client.getPrompt({ name: "paint", arguments: { brief: "a red kite" } });
    expect(JSON.stringify(messages)).toContain("a red kite");
  });
});
