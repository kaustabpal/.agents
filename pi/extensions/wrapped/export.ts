import { crc32, deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { behavior } from "./behavior.js";
import { H, portrait, W } from "./portrait.js";
import type { Card, Hero, WrappedStats } from "./types.js";

// Five columns per glyph, low bit at the top.
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-./:#'!,%";
const glyphs = [
  "7e0909097e","7f49494936","3e41414122","7f4141221c","7f49494941","7f09090901",
  "3e4141497a","7f0808087f","00417f4100","2040413f01","7f08142241","7f40404040",
  "7f020c027f","7f0408107f","3e4141413e","7f09090906","3e4151215e","7f09192946",
  "2649494932","01017f0101","3f4040403f","1f2040201f","7f2018207f","6314081463",
  "0304780403","6151494543","3e5149453e","00427f4000","4261514946","2241494936",
  "1814127f10","2745454539","3e49494932","0171090503","3649494936","264949493e",
  "0808080808","0060600000","6010080403","0036360000","147f147f14","0007030000","00005f0000","0040600000","6313086463",
].map(s => Buffer.from(s, "hex"));

function chunk(name: string, data: Buffer) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length);
  out.write(name, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, -4)), 8 + data.length);
  return out;
}

function wrapBitmapText(text: string, maxCols: number, maxLines: number): string[] {
  const words = text.replace(/[“”"]/g, "'").replace(/[‘’]/g, "'").replace(/[—–]/g, "-").split(/\s+/).filter(Boolean);
  const lines: string[] = [""];
  for (const word of words) {
    const last = lines.length - 1;
    if (lines[last].length + word.length + (lines[last] ? 1 : 0) > maxCols) {
      if (lines.length >= maxLines) {
        const cur = lines[last];
        lines[last] = cur.length > maxCols - 3 ? cur.slice(0, maxCols - 3).trimEnd() + "..." : cur + "...";
        break;
      }
      lines.push(word);
    } else {
      lines[last] += (lines[last] ? " " : "") + word;
    }
  }
  return lines;
}

export function cardPng(stats: WrappedStats, hero: Hero, back = false, swotCard?: Card): Buffer {
  const width = 360, height = 500, scale = 3;
  const ink = 0x060a14, panel = 0x0d1928, pale = 0xe8f8ff, dim = 0x91a9c6;
  const acid = 0xceff32, cyan = 0x21f5fa, pink = 0xff388e, rule = 0x254158;
  const rank = hero.tier === "Legendary" ? acid : hero.tier === "Epic" ? 0xc6a4ff : hero.tier === "Rare" ? cyan : pale;
  const px = new Uint32Array(width * height).fill(ink);

  function box(x: number, y: number, w: number, h: number, color: number) {
    const x0 = Math.max(0, x), y0 = Math.max(0, y);
    const x1 = Math.min(width, x + w), y1 = Math.min(height, y + h);
    for (let j = y0; j < y1; j++) px.fill(color, j * width + x0, j * width + x1);
  }
  function label(s: string, x: number, y: number, size: number, color: number, align = "left", spacing = 1) {
    const w = (5 * size + spacing) * s.length - spacing;
    let left = align === "center" ? x - Math.floor(w / 2) : align === "right" ? x - w : x;
    for (const c of s.toUpperCase()) {
      const glyph = glyphs[alphabet.indexOf(c)];
      if (glyph) {
        for (let i = 0; i < 5; i++) {
          for (let j = 0; j < 7; j++) {
            if (glyph[i] & (1 << j)) box(left + i * size, y + j * size, size, size, color);
          }
        }
      }
      left += 5 * size + spacing;
    }
  }
  function slant(x: number, y: number, w: number, h: number, color: number) {
    for (let i = 0; i < h; i++) box(x + Math.floor((h - i) * 0.55), y + i, w, 1, color);
  }
  function bars(x: number, y: number, n: number, color: number) {
    for (let i = 0; i < n; i++) slant(x + i * 6, y, 3, 8, color);
  }

  // Edge routing, registration marks and serial number.
  box(6, 6, 348, 488, rule); box(7, 7, 346, 486, ink);
  box(6, 6, 85, 2, cyan); box(6, 6, 2, 27, cyan);
  box(320, 492, 34, 2, pink); box(352, 464, 2, 28, pink);
  bars(17, 19, 3, acid);
  label("PI WRAPPED", 43, 20, 1, pale, "left", 2);
  label("// " + stats.scopeLabel, 130, 20, 1, cyan);
  label("#" + hero.edition, 342, 20, 1, dim, "right", 2);

  if (back) {
    const card = swotCard ?? behavior(stats).card;
    const colors = [cyan, pink, acid, 0xb994ff];
    box(19, 37, 322, 1, cyan);
    label("SWOT", 20, 53, 3, pale, "left", 3);
    label(hero.personality.slice(0, 22), 340, 60, 1, acid, "right", 2);
    label(
      (hero.aiGenerated ? "AI PROFILE  //  " : "INTERACTION PROFILE  //  ") + hero.sample + " SESSIONS",
      20,
      87,
      1,
      dim,
    );
    for (const [i, row] of card.rows.slice(0, 4).entries()) {
      const y = 109 + 87 * i, color = colors[i];
      box(19, y, 322, 79, panel); box(19, y, 2, 79, color);
      label(row.label, 31, y + 11, 2, color, "left", 1);
      bars(302, y + 14, 4, color);
      const lines = wrapBitmapText(row.text, 49, 4);
      lines.forEach((text, j) => label(text, 31, y + 34 + 11 * j, 1, pale));
    }
    label(
      hero.aiGenerated ? "SYNTHESIZED FROM YOUR 2026 PI SESSIONS" : "PROMPT PATTERNS  //  HEURISTIC ESTIMATES",
      180,
      468,
      1,
      dim,
      "center",
    );
  } else {
    box(12, 37, 336, 176, 0x010203);
    box(12, 36, 336, 1, cyan); box(12, 213, 336, 1, pink);
    for (const x of [18, 341]) {
      for (const y of [43, 206]) {
        box(x === 18 ? x : x - 9, y, 10, 1, pale); box(x, y === 43 ? y : y - 9, 1, 10, pale);
      }
    }
    slant(18, 203, 90, 20, rank); label(hero.tier, 68, 210, 1, ink, "center", 2);
    slant(258, 203, 78, 20, ink); label("LV. " + hero.level, 304, 210, 1, cyan, "center", 2);
    label(hero.name, 20, 237, hero.name.length <= 18 ? 3 : 2, pale, "left", 2);
    label(hero.medium.slice(0, 26), 21, 268, 1, cyan, "left", 2);
    bars(285, 266, 9, rule); bars(285, 266, 3, pink);
    box(20, 285, 320, 1, rule);
    label(hero.aiGenerated ? "COLLABORATION SCORES" : "SHARE OF SESSIONS", 21, 296, 1, dim, "left", 1);
    label(hero.sample + " SESSIONS ANALYZED", 339, 296, 1, dim, "right");
    for (const [i, a] of hero.attributes.entries()) {
      const y = 317 + 17 * i;
      const color = [cyan, pink, 0xb994ff, acid][i];
      label(a.name, 21, y, 1, pale, "left", 2);
      for (let j = 0; j < 25; j++) slant(135 + j * 6, y, 4, 7, j < Math.round(a.value / 4) ? color : 0x1c2e45);
      const valStr = hero.aiGenerated ? String(a.value) : (hero.sample ? a.value + "%" : "--");
      label(valStr, 338, y, 1, color, "right", 2);
    }
    box(19, 388, 322, 64, panel); box(19, 388, 2, 64, cyan);
    label("INTERACTION TYPE", 30, 397, 1, cyan, "left", 2);
    const pSize = hero.personality.length <= 19 ? 2 : 1;
    label(hero.personality, 30, pSize === 2 ? 411 : 415, pSize, pale, "left", pSize === 2 ? 2 : 1);
    const tag = hero.tagline.length <= 50 ? hero.tagline : hero.tagline.slice(0, 47).trimEnd() + "...";
    label(tag, 30, 436, 1, dim);
    for (let i = 0; i < 30; i++) if ((hero.seed >>> i) & 1) box(269 + 2 * i, 397, 1, 15, pink);
    label(stats.sessions + " SESSIONS  //  " + stats.activeDays + " DAYS  //  " + stats.prompts.length + " PROMPTS", 180, 469, 1, pale, "center", 1);
  }

  box(20, 485, 320, 1, rule); box(20, 485, 42, 1, cyan);
  const art = back ? undefined : portrait(hero);
  return encode(width * scale, height * scale, (x, y) => {
    const c = px[Math.floor(y / scale) * width + Math.floor(x / scale)];
    if (art && c === 0x010203) return art[(y - 37 * scale) * W + x - 12 * scale];
    return c;
  });
}

export function printPng(hero: Hero) {
  const art = portrait(hero);
  return encode(W, H, (x, y) => art[y * W + x]);
}

function encode(width: number, height: number, pixel: (x: number, y: number) => number) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  const raw = Buffer.alloc(height * (width * 3 + 1));
  let pos = 0;
  for (let y = 0; y < height; y++) {
    pos++;
    for (let x = 0; x < width; x++) {
      const c = pixel(x, y);
      raw[pos++] = c >> 16; raw[pos++] = c >> 8; raw[pos++] = c;
    }
  }
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

export function saveCard(
  stats: WrappedStats,
  hero: Hero,
  dir = join(homedir(), "Downloads"),
  back: boolean | "art" = false,
  swotCard?: Card,
) {
  mkdirSync(dir, { recursive: true });
  const name = `pi-wrapped-${hero.edition}${back === "art" ? "-art" : back ? "-swot" : ""}.png`;
  const data = back === "art" ? printPng(hero) : cardPng(stats, hero, back, swotCard);
  const path = join(dir, name);
  try { writeFileSync(path, data, { flag: "wx" }); }
  catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    const extra = join(dir, name.replace(".png", `-${Date.now()}.png`));
    writeFileSync(extra, data, { flag: "wx" });
    return extra;
  }
  return path;
}
