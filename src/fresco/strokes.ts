/** A pen position in document pixels, with pressure from 0 to 1. */
export interface PenPoint {
  x: number;
  y: number;
  pressure: number;
}

export type Shape =
  | { type: "line"; x1: number; y1: number; x2: number; y2: number }
  | { type: "rectangle"; x: number; y: number; width: number; height: number }
  | { type: "ellipse"; cx: number; cy: number; rx: number; ry: number }
  | { type: "polygon"; points: { x: number; y: number }[] };

/** The strokes that draw a shape's outline. Corners start new strokes, because Fresco's smoothing rounds them. */
export function shapeStrokes(shape: Shape, pressure: number): PenPoint[][] {
  const p = (x: number, y: number): PenPoint => ({ x, y, pressure });
  const edges = (pts: { x: number; y: number }[]) =>
    pts.map((a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      return [p(a.x, a.y), p(b.x, b.y)];
    });
  switch (shape.type) {
    case "line":
      return [[p(shape.x1, shape.y1), p(shape.x2, shape.y2)]];
    case "rectangle": {
      const { x, y, width: w, height: h } = shape;
      return edges([{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]);
    }
    case "polygon":
      return edges(shape.points);
    case "ellipse": {
      const n = 72;
      // A little more than one turn, so the ends overlap.
      return [Array.from({ length: n + 4 }, (_, i) => {
        const a = (i / n) * 2 * Math.PI;
        return p(shape.cx + shape.rx * Math.cos(a), shape.cy + shape.ry * Math.sin(a));
      })];
    }
  }
}
