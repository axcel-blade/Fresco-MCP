import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { extname } from "node:path";
import { z } from "zod";
import type { ExportFormat } from "../../fresco/adapter.js";
import { confirm } from "../../schemas/common.js";
import { defineTool, DESTRUCTIVE, READ_ONLY, requireConfirm, WithImage, WRITE, type ToolContext } from "./registry.js";

export function registerDocumentTools(server: McpServer, ctx: ToolContext): void {
  const { bridge, paths } = ctx;

  defineTool(server, ctx, {
    name: "fresco_status",
    title: "Fresco status",
    description: "Check Fresco: installed, running, its version, the screen it shows, the open document, any dialog waiting for an answer, and the folders this server may use.",
    input: {},
    annotations: READ_ONLY,
    handler: async () => ({ ...(await bridge.run("status", {})), allowedPaths: paths.allowedRoots }),
  });

  defineTool(server, ctx, {
    name: "launch_fresco",
    title: "Launch Fresco",
    description: "Start Fresco, or do nothing when it already runs.",
    input: {},
    annotations: WRITE,
    handler: () => bridge.run("launch", {}),
  });

  defineTool(server, ctx, {
    name: "answer_dialog",
    title: "Answer dialog",
    description: "Press a button of the dialog Fresco shows. Read the dialog with fresco_status and ask the user which button to press.",
    input: { button: z.string().min(1).max(80).describe("The button's text, as fresco_status lists it"), confirm },
    annotations: DESTRUCTIVE,
    handler: async ({ button, confirm: ok }) => {
      requireConfirm(ok, `This presses "${button}" in a Fresco dialog.`);
      return bridge.run("answer_dialog", { button });
    },
  });

  defineTool(server, ctx, {
    name: "list_recent_documents",
    title: "List recent documents",
    description: "List the recent documents on Fresco's home screen. Only those that fit in the window are listed.",
    input: {},
    annotations: READ_ONLY,
    handler: () => bridge.run("list_recent", {}),
  });

  defineTool(server, ctx, {
    name: "create_document",
    title: "Create document",
    description: "Create a document from Fresco's home screen, with a white background and one empty layer. Fresco names it by date and saves it to the user's Creative Cloud.",
    input: {
      width: z.number().int().min(64).max(8192).default(2048).describe("Width in pixels"),
      height: z.number().int().min(64).max(8192).default(1536).describe("Height in pixels"),
    },
    annotations: WRITE,
    handler: (args) => bridge.run("create_document", args),
  });

  defineTool(server, ctx, {
    name: "open_recent_document",
    title: "Open recent document",
    description: "Open a document from list_recent_documents.",
    input: { name: z.string().min(1).max(300).describe("Name from list_recent_documents") },
    annotations: WRITE,
    handler: (args) => bridge.run("open_recent", args),
  });

  defineTool(server, ctx, {
    name: "open_file",
    title: "Open file",
    description: "Import a .psd or .psb file from an allowed folder as a new Fresco document. The file itself is not changed.",
    input: { path: z.string().min(1).describe("File path. Relative paths start at the first allowed folder") },
    annotations: WRITE,
    handler: ({ path }) => bridge.run("open_file", { path: paths.resolve(path, { extensions: [".psd", ".psb"], mustExist: true }) }),
  });

  defineTool(server, ctx, {
    name: "get_document",
    title: "Get document",
    description: "Name, size in pixels and saved state of the open document.",
    input: {},
    annotations: READ_ONLY,
    handler: () => bridge.run("document_info", {}),
  });

  defineTool(server, ctx, {
    name: "save_document",
    title: "Save document",
    description: "Save the open document now, to the user's Creative Cloud. Use export_document for a file on this computer.",
    input: {},
    annotations: WRITE,
    handler: () => bridge.run("save_document", {}),
  });

  defineTool(server, ctx, {
    name: "close_document",
    title: "Close document",
    description: "Go back to Fresco's home screen. Fresco saves the document on the way.",
    input: {},
    annotations: WRITE,
    handler: () => bridge.run("close_document", {}),
  });

  defineTool(server, ctx, {
    name: "export_document",
    title: "Export document",
    description: "Export the open document to an allowed folder as .png, .jpg, .psd (with layers) or .pdf.",
    input: {
      path: z.string().min(1).describe("File path ending in .png, .jpg, .psd or .pdf. Relative paths start at the first allowed folder"),
      overwrite: z.boolean().default(false).describe("Replace the file if it exists"),
    },
    annotations: DESTRUCTIVE,
    handler: ({ path, overwrite }) => {
      const full = paths.resolveOutput(path, { extensions: [".png", ".jpg", ".psd", ".pdf"], overwrite });
      return bridge.run("export_document", { path: full, format: extname(full).slice(1).toLowerCase() as ExportFormat });
    },
  });

  defineTool(server, ctx, {
    name: "view_canvas",
    title: "View canvas",
    description: "Take a picture of the whole canvas as Fresco shows it. Resets the zoom so that the document fits. Use it to check the work.",
    input: { maxSize: z.number().int().min(128).max(2048).default(1024).describe("Longest side of the picture in pixels") },
    annotations: READ_ONLY,
    handler: async (args) => {
      const { png, width, height } = await bridge.run("view_canvas", args);
      return new WithImage(png, { width, height });
    },
  });

  defineTool(server, ctx, {
    name: "place_image",
    title: "Place image",
    description: "Place an image file on a new layer, centered on the canvas at its own size.",
    input: { path: z.string().min(1).describe("A .jpg, .jpeg, .png, .bmp, .gif or .tif file in an allowed folder") },
    annotations: WRITE,
    handler: ({ path }) => bridge.run("place_image", { path: paths.resolve(path, { extensions: [".jpg", ".jpeg", ".png", ".bmp", ".gif", ".tif"], mustExist: true }) }),
  });
}
