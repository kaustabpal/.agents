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

export function rgbaStrip(width: number, height: number) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6; // RGBA
  const stride = 1 + width * 4; // Each scanline starts with filter 0.
  const pixels = Buffer.alloc(stride * height);
  return { pixels, stride, encode: () => Buffer.concat([
    signature, chunk("IHDR", header), chunk("IDAT", deflateSync(pixels, { level: 1 })), end,
  ]) };
}
