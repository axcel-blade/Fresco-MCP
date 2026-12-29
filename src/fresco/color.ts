/** Fresco's own color model: hue 0-360, saturation and brightness 0-100, whole numbers. */
export interface Color {
  hue: number;
  saturation: number;
  brightness: number;
}

export function hexToColor(hex: string): Color {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let hue = 0;
  if (d > 0) {
    if (max === r) hue = ((g - b) / d + 6) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
  }
  return { hue: Math.round(hue * 60) % 360, saturation: Math.round(max ? (d / max) * 100 : 0), brightness: Math.round(max * 100) };
}
