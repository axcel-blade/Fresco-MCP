# Test report

## 2026-12-29, Fresco 5.7.1 (development build)

Windows 11 Pro (build 26300), 2560 × 1600 at 150%, Fresco 5.7.1.1466 in English, Node.js 26.3.1. The built server was run through an MCP client.

**Status: incomplete.** Every tool except `answer_dialog` was run in Fresco one after another while it was being developed. The complete live test
(`pnpm test:e2e`) has not yet passed from start to end, and the last changes listed below were not confirmed in Fresco.

Sample file: *The Great Wave off Kanagawa*, 960 × 662 JPEG,
[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:The_Great_Wave_off_Kanagawa.jpg), public domain. The imported `.psd` was exported by Fresco itself.

### Passed

| Area | What was checked |
|---|---|
| Documents | 1200 × 800 document created and its size read back; closed, listed and reopened; `.psd` imported with its layers; saved |
| Export | `.png` and `.jpg` are 1200 × 800, `.psd` is 1200 × 800 RGB, `.pdf` is a valid PDF |
| Position | A 600 × 400 rectangle drawn at 300, 200 and measured in the exported `.png`: left, right and bottom edges were within 1 pixel. The top edge was hidden by other artwork. |
| Brushes | Pixel, live and vector brushes, eraser; brush list, size 10, 20 and 40, colors, fill, undo, redo, pressure. The smudge tool was selected but not used. |
| Layers | Add, opacity 50%, Multiply, duplicate, delete, hide, show, lock, unlock, mask, merge down, convert to pixels |
| Images | Sample photo placed on its own layer |

### Found and fixed

- Fresco crashed while the helper held references to closed controls. The helper now keeps values only.
- Strokes ran about 20 pixels past their end. They now slow down first.
- Drawing in a Fresco window that had been resized landed in the wrong place. The server now maximizes Fresco and checks the canvas position first.

### Not confirmed

- Drawing after Fresco was resized. The check correctly refused to draw. That reopening the document solves it was not tried.
- The faster switch to Fresco when another application is in front.
- `answer_dialog`. It is covered only by automated tests.
- `.psb` import, documents over 2100 pixels, other screen sizes and scales, other languages, other Fresco versions.

### Known problem

Fresco crashed twice in its own .NET runtime (`coreclr.dll`, 0xc0000005). The second time was after the first fix, just after an image was placed in
an 8192 × 800 document. About 500 more reads of its window and five more placed images did not repeat it. The cause is not known.
