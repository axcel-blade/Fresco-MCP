import { describe, expect, it } from "vitest";
import { canvasRect, clearZoom, toPenInput } from "../../src/fresco/canvas.js";
import { hexToColor } from "../../src/fresco/color.js";
import { shapeStrokes } from "../../src/fresco/strokes.js";

// Measured in Fresco 5.7.1, maximized on a 2560 x 1600 screen at 150%.
const view = { x: 0, y: 42, width: 2560, height: 1486 };
const doc = { width: 1200, height: 800 };

describe("canvas position", () => {
  it("matches the position measured in Fresco", () => {
    expect(canvasRect(view, doc, 150)).toEqual({ x: 380, y: 185, width: 1800, height: 1200 });
  });

  it("picks the largest zoom that stays clear of the panels", () => {
    const panel = { x: 0, y: 0, width: 400, height: 2000 };
    const zoom = clearZoom(view, doc, [panel]);
    expect(canvasRect(view, doc, zoom).x).toBeGreaterThanOrEqual(400);
    expect(canvasRect(view, doc, zoom + 1).x).toBeLessThan(400);
    expect(clearZoom(view, doc, [{ x: 1200, y: 700, width: 200, height: 200 }])).toBe(0);
  });
});

describe("pen input", () => {
  it("blends pressure, and slows down towards the end so that Fresco does not draw past it", () => {
    const input = toPenInput([{ x: 0, y: 0, pressure: 0 }, { x: 100, y: 0, pressure: 1 }, { x: 200, y: 0, pressure: 1 }], { x: 100, y: 50, width: 0, height: 0 }, 100);
    expect(input.slice(0, 3)).toEqual([100, 50, 1]);
    expect(input.slice(3, 6)).toEqual([106, 50, 61]);
    const xs = input.filter((_, i) => i % 3 === 0);
    expect(xs.at(-1)).toBe(300);
    expect(xs).toContain(200);
    const steps = xs.slice(1).map((x, i) => x - xs[i]!);
    expect(Math.max(...steps)).toBeLessThanOrEqual(7);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps.slice(-12))).toBeLessThanOrEqual(2);
  });

  it("accepts a single point", () => {
    expect(toPenInput([{ x: 1, y: 1, pressure: 0.5 }], { x: 0, y: 0, width: 0, height: 0 }, 200).slice(0, 3)).toEqual([2, 2, 512]);
  });
});

it("draws corners as separate strokes, and closes shapes", () => {
  const strokes = shapeStrokes({ type: "rectangle", x: 0, y: 0, width: 10, height: 5 }, 1);
  expect(strokes).toHaveLength(4);
  expect(strokes[3]![1]).toEqual({ x: 0, y: 0, pressure: 1 });
  expect(shapeStrokes({ type: "ellipse", cx: 0, cy: 0, rx: 1, ry: 1 }, 1)).toHaveLength(1);
});

it.each([
  ["#000000", 0, 0, 0],
  ["ffffff", 0, 0, 100],
  ["#ff0000", 0, 100, 100],
  ["#1E90FF", 210, 88, 100],
  ["#ff00ff", 300, 100, 100],
])("converts %s", (hex, hue, saturation, brightness) => {
  expect(hexToColor(hex)).toEqual({ hue, saturation, brightness });
});
