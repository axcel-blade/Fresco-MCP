import type { PenPoint } from "./strokes.js";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Where a document appears: Fresco centers it in its window after the view is reset. */
export function canvasRect(view: Rect, doc: { width: number; height: number }, zoom: number): Rect {
  const width = (doc.width * zoom) / 100;
  const height = (doc.height * zoom) / 100;
  return { x: view.x + (view.width - width) / 2, y: view.y + (view.height - height) / 2, width, height };
}

/** The largest whole-percent zoom that shows the whole document clear of Fresco's panels, or 0. */
export function clearZoom(view: Rect, doc: { width: number; height: number }, obstacles: Rect[], max = 400): number {
  const fits = (zoom: number) => {
    const r = canvasRect(view, doc, zoom);
    return r.x >= view.x && r.y >= view.y && !obstacles.some((o) => overlaps(r, o));
  };
  for (let zoom = max; zoom > 0; zoom--) if (fits(zoom)) return zoom;
  return 0;
}

const SPACING = 6;
/** Fresco draws ahead of a moving pen, so a stroke that stops at full speed ends too far. */
const BRAKING = 8;
const REST = 5;

/** Screen x, y, pressure (0-1024) triples for the helper, evenly spaced along the stroke and closer together towards its end. */
export function toPenInput(stroke: PenPoint[], canvas: Rect, zoom: number): number[] {
  const at = (p: PenPoint) => ({ x: canvas.x + (p.x * zoom) / 100, y: canvas.y + (p.y * zoom) / 100, pressure: p.pressure });
  const out: number[] = [];
  const push = (p: { x: number; y: number; pressure: number }) => out.push(Math.round(p.x), Math.round(p.y), Math.max(1, Math.round(p.pressure * 1024)));
  const points = stroke.map(at);
  push(points[0]!);
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y));
  let left = lengths.reduce((a, b) => a + b, 0);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const length = lengths[i - 1]!;
    for (let done = 0; done < length; ) {
      const step = Math.min(length - done, SPACING, Math.max(1, left / BRAKING));
      done += step;
      left -= step;
      const f = length - done < 0.01 ? 1 : done / length;
      if (f === 1) done = length;
      push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, pressure: a.pressure + (b.pressure - a.pressure) * f });
    }
  }
  for (let i = 0; i < REST; i++) push(points.at(-1)!);
  return out;
}
