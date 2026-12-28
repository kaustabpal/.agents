import { allocateImageId, getCellDimensions, renderImage } from "@earendil-works/pi-tui";
import { rgbaStrip } from "../../png.js";

type RGB = { r: number; g: number; b: number };

// Each pixel belongs to one cell. The vertical edges get half a stroke
// from either side, including where two different colour bands meet.
export function hexStrip(colors: RGB[], filled: number, pitch: number, height: number) {
  const width = colors.length * pitch;
  const { pixels, stride, encode } = rgbaStrip(width, height);
  const stroke = pitch * 0.12;
  const radius = (width - stroke) / (2 * colors.length);
  for (let x = 0; x < width; x++) {
    const u = x + 0.5 - stroke / 2;
    const i = Math.max(0, Math.min(colors.length - 1, Math.floor(u / (2 * radius))));
    const dx = Math.abs(u - (2 * i + 1) * radius);
    const { r, g, b } = colors[i];
    for (let y = 0; y < height; y++) {
      const dy = Math.abs(y + 0.5 - height / 2);
      // Distance to the nearest of the six sides of a point-up hexagon.
      const inset = radius - Math.max(dx, (dx + Math.sqrt(3) * dy) / 2);
      const edge = i < filled ? inset : -Math.abs(inset);
      const alpha = Math.max(0, Math.min(1, edge + stroke / 2 + 0.5));
      if (!alpha) continue;
      // Keep the common side visible between two lit cells.
      const seam = i < filled && (u < (2 * i + 1) * radius ? i > 0 : i + 1 < filled);
      const shade = seam && radius - dx < stroke / 2 ? 0.55 : 1;
      const offset = y * stride + 1 + x * 4;
      pixels[offset] = Math.round(r * shade);
      pixels[offset + 1] = Math.round(g * shade);
      pixels[offset + 2] = Math.round(b * shade);
      pixels[offset + 3] = Math.round(255 * alpha);
    }
  }
  return encode();
}

let cached: { key: string; bar: string } | undefined;
let imageId: number | undefined;

export function honeycomb(colors: RGB[], filled: number) {
  const cell = getCellDimensions();
  const pitch = 24;
  const widthPx = colors.length * pitch;
  const heightPx = Math.round(pitch * cell.heightPx / cell.widthPx);
  if (!widthPx || widthPx > 4096 || !(heightPx >= 28 && heightPx <= 128)) return;
  const key = JSON.stringify([cell, colors, filled]);
  if (cached?.key === key) return cached.bar;
  const png = hexStrip(colors, filled, pitch, heightPx);
  const image = renderImage(png.toString("base64"), { widthPx, heightPx }, {
    maxWidthCells: colors.length, maxHeightCells: 1, moveCursor: false, imageId: imageId ??= allocateImageId(),
  });
  if (!image || image.rows !== 1 || image.columns !== colors.length) return;
  const bar = image.sequence + " ".repeat(image.columns);
  cached = { key, bar };
  return bar;
}
