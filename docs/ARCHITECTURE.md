# Architecture

```
AI client ──stdio──> MCP server ──> bridge (queue, timeout) ──> adapter ──> helper process ──> Fresco
```

A tool call is checked against its schema, turned into one operation, and run by the bridge. The bridge runs one operation at a
time and stops waiting after `FRESCO_TIMEOUT_MS`. The adapter does the work in Fresco.

## Reaching Fresco

Adobe Fresco has no scripting, plugin or command line interface. The adapter therefore works its window:

1. `fresco-scripts/bridge.ps1` runs in Windows PowerShell and answers a few fixed requests, one JSON line each: list the controls,
   press one, move a slider, answer a file dialog, send pen strokes, take a picture of the window.
2. It finds controls through Windows UI Automation, by the ids Fresco gives them, not by screen position.
3. Strokes are synthetic pen input, so they carry pressure. The pen is lifted as soon as another window comes to the front.
4. `src/fresco/app-adapter.ts` combines these requests into operations, and reads the result back from Fresco before it reports success.

### Finding the canvas

Fresco does not say where the canvas is. Before drawing, the adapter maximizes Fresco, resets the view, and sets the largest zoom that keeps
the whole document clear of the panels. Fresco centers it, so its position follows from its size. The adapter then checks that Fresco's plain
background shows on all four sides, and refuses to draw if not.

### Things to know when changing the helper

- Snapshots hold values, never live references to controls. Holding references to controls that Fresco had closed made it crash.
- An open tooltip hides most of the main window from UI Automation, so the content window inside it is asked directly.
- Text is typed only while Fresco's number pad is open. Elsewhere, letters are Fresco shortcuts.
- Strokes slow down towards their end, because Fresco draws ahead of a moving pen.

## Code

| Path | Purpose |
|---|---|
| `src/index.ts` | Command line entry |
| `src/server.ts` | Builds the MCP server |
| `src/fresco/adapter.ts` | The operations the server may run, and the adapter interface |
| `src/fresco/app-adapter.ts` | Connection to the real Fresco |
| `src/fresco/mock-adapter.ts` | Simulated Fresco for tests |
| `src/fresco/bridge.ts` | Queue and timeouts |
| `src/mcp/` | Tools, resources and prompts |
| `src/schemas/` | Inputs shared by several tools |
| `src/config/` | Settings from the environment and `.env` |
| `src/utils/` | Errors, logging and the folder allowlist |
| `src/fresco/helper.ts` | Starts the helper process and talks to it |
| `src/fresco/ui.ts` | Finds, presses and waits for controls |
| `src/fresco/canvas.ts`, `strokes.ts`, `color.ts` | Canvas position, pen input, shapes and colors |
| `fresco-scripts/bridge.ps1` | The Windows helper |

## Results

A successful call returns `ok`, `tool`, `source` (`fresco` or `mock`), `data` and `warnings`. A failed call returns `ok: false` and an
`error` with a `code` from `src/utils/errors.ts` and a `message`. Logs go to stderr and `logs/`, because stdout carries the protocol.
