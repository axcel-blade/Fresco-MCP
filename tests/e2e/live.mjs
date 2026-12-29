/**
 * Runs the built server against the real Fresco. Works only in a document it creates itself, and needs Fresco to be
 * closed or on its home screen. Do not use the mouse or keyboard meanwhile.
 *   pnpm build && pnpm test:e2e [folder for the exports and pictures]
 */
import { Buffer } from "node:buffer";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = resolve(import.meta.dirname, "../..");
const out = resolve(process.argv[2] ?? join(tmpdir(), "fresco-mcp-live"));
mkdirSync(out, { recursive: true });
const client = new Client({ name: "e2e", version: "0" });
await client.connect(new StdioClientTransport({
  command: process.execPath,
  args: [resolve(root, "dist/index.js")],
  env: { ...process.env, FRESCO_ADAPTER: "auto", LOG_LEVEL: "error", ALLOWED_PATHS: out },
}));

async function call(name, args = {}) {
  const started = Date.now();
  const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 180000 });
  const body = JSON.parse(result.content[0].text);
  if (!body.ok) throw new Error(`${name}: ${body.error.code} ${body.error.message}`);
  if (body.source === "mock") throw new Error(`${name}: answered by the mock, not by Fresco`);
  console.log(`ok  ${name}  ${((Date.now() - started) / 1000).toFixed(1)}s  ${JSON.stringify(body.data).slice(0, 160)}`);
  const picture = result.content.find((c) => c.type === "image");
  if (picture) writeFileSync(join(out, `view-${Date.now()}.png`), Buffer.from(picture.data, "base64"));
  return body.data;
}
const check = (ok, what) => {
  if (!ok) throw new Error(`check failed: ${what}`);
};

try {
  const status = await call("launch_fresco");
  check(status.screen === "home", "Fresco must be on its home screen");
  const doc = await call("create_document", { width: 1200, height: 800 });
  check(doc.width === 1200 && doc.height === 800, "size");
  await call("list_brushes", { category: "Basic" });
  await call("select_brush", { category: "Basic", brush: "Hard round" });
  check(Math.abs((await call("set_brush_size", { size: 20 })).size - 20) <= 1, "brush size");
  await call("set_color", { hex: "#1E90FF" });
  await call("draw_shape", { shape: { type: "rectangle", x: 100, y: 100, width: 1000, height: 600 }, pressure: 1 });
  await call("set_color", { hex: "#D62828" });
  await call("draw_shape", { shape: { type: "ellipse", cx: 600, cy: 400, rx: 200, ry: 150 }, pressure: 1 });
  await call("fill_area", { x: 600, y: 400 });
  await call("view_canvas");
  const layers = await call("add_layer");
  await call("select_brush", {});
  await call("draw_strokes", { strokes: [[{ x: 200, y: 200 }, { x: 1000, y: 200 }]] });
  await call("set_layer", { index: 1, opacity: 50, blendMode: "Multiply" });
  check((await call("layer_action", { index: 1, action: "duplicate" })).length === layers.length + 1, "duplicate");
  check((await call("layer_action", { index: 1, action: "delete", confirm: true })).length === layers.length, "delete");
  await call("undo");
  await call("redo");
  const png = join(out, "live.png");
  await call("export_document", { path: "live.png", overwrite: true });
  const bytes = readFileSync(png);
  check(bytes.readUInt32BE(16) === 1200 && bytes.readUInt32BE(20) === 800, "exported size");
  for (const f of ["live.jpg", "live.psd", "live.pdf"]) {
    await call("export_document", { path: f, overwrite: true });
    check(existsSync(join(out, f)) && statSync(join(out, f)).size > 1000, f);
  }
  await call("place_image", { path: "live.png" });
  await call("view_canvas");
  await call("save_document");
  const { name } = await call("close_document");
  check((await call("list_recent_documents")).some((d) => d.name === name), "recent documents");
  await call("open_recent_document", { name });
  await call("close_document");
  await call("open_file", { path: "live.psd" });
  await call("close_document");
  console.log(`passed. Exports and pictures: ${out}\nDelete the test documents in Fresco: "${name}" and "live".`);
} catch (err) {
  console.error(`FAILED  ${err.message}`);
  process.exitCode = 1;
} finally {
  await client.close();
}
