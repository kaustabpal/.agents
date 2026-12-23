import { crc32, deflateSync } from "node:zlib";

// Transparent, one-row PNG for Pi's Kitty renderer. No temporary files or external encoder.
function chunk(type: string, bytes: Buffer) {
  const out = Buffer.alloc(12 + bytes.length);
  out.writeUInt32BE(bytes.length);
  out.write(type, 4);
  bytes.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4);
  return out;
}

const signature = Buffer.from("89504e470d0a1a0a", "hex");
const end = chunk("IEND", Buffer.alloc(0));

export function harmonicPng(width: number, height: number, t: number) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6; // RGBA
  const stride = 1 + width * 4; // Each scanline starts with filter 0.
  const pixels = Buffer.alloc(stride * height);
  const mid = Math.floor(height / 2);
  const cycles = Math.min(3.8, 1.2 + width / 430);
  const spread = 1.38 + 1.15 * Math.sin(t * 1.27);
  const tau = Math.PI * 2;

  // Blend the traces in a transparent layer so the terminal background shows through.
  function dot(x: number, y: number, r: number, g: number, b: number, opacity: number) {
    if (opacity <= 0 || y < 0 || y >= height) return;
    const i = y * stride + 1 + x * 4;
    const alpha = opacity + (1 - opacity) * pixels[i + 3] / 255;
    const f = opacity / alpha;
    pixels[i] += (r - pixels[i]) * f;
    pixels[i + 1] += (g - pixels[i + 1]) * f;
    pixels[i + 2] += (b - pixels[i + 2]) * f;
    pixels[i + 3] = Math.round(255 * alpha);
  }

  for (let i = 0; i < width; i++) {
    const x = i / (width - 1);
    const envelope = Math.sin(Math.PI * x) ** 2;
    const swell = .68 + .32 * Math.cos(tau * (x - .14 * t));
    dot(i, mid, 73, 68, 65, 1);
    for (let j = 0; j < 7; j++) {
      const v = j / 6, u = 2 * v - 1;
      const a = tau * (cycles * x - .31 * t) + u * spread;
      const y = mid - height * .38 * envelope * swell * Math.sin(a + .11 * Math.sin(2 * a + u * 2));
      const alpha = (.28 + .46 * Math.cos(tau * v) ** 2) * Math.min(1, envelope * 2);
      // Contact's orange, amber and violet traces.
      const r = u < 0 ? 236 - 19 * u : 236 - 56 * u;
      const g = u < 0 ? 189 + 59 * u : 189 - 19 * u;
      const b = u < 0 ? 138 + 58 * u : 138 + 64 * u;
      const row = Math.floor(y);
      dot(i, row, r, g, b, alpha * (1 - (y - row)));
      dot(i, row + 1, r, g, b, alpha * (y - row));
    }
  }
  return Buffer.concat([signature, chunk("IHDR", header), chunk("IDAT", deflateSync(pixels, { level: 1 })), end]);
}
