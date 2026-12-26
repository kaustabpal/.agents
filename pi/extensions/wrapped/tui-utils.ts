import { stripVTControlCharacters } from "node:util";

// Matches ANSI CSI/OSC escape sequences so we can preserve colors while measuring/truncating text.
const ANSI_RE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

function charWidth(cp: number): number {
  if (cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f)) return 0;
  // Common combining marks & variation selectors
  if (
    (cp >= 0x0300 && cp <= 0x036f) ||
    (cp >= 0x1ab0 && cp <= 0x1aff) ||
    (cp >= 0x200b && cp <= 0x200f) ||
    (cp >= 0xfe00 && cp <= 0xfe0f)
  ) {
    return 0;
  }
  // Wide CJK / fullwidth / emoji blocks
  if (
    cp >= 0x1100 &&
    (cp <= 0x115f ||
      cp === 0x2329 ||
      cp === 0x232a ||
      (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
      (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe10 && cp <= 0xfe19) ||
      (cp >= 0xfe30 && cp <= 0xfe6f) ||
      (cp >= 0xff00 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x1f300 && cp <= 0x1faff) ||
      (cp >= 0x20000 && cp <= 0x3fffd))
  ) {
    return 2;
  }
  return 1;
}

export function visibleWidth(text: string): number {
  const plain = stripVTControlCharacters(text);
  let width = 0;
  for (const ch of plain) {
    width += charWidth(ch.codePointAt(0) ?? 0);
  }
  return width;
}

export function truncateToWidth(text: string, maxWidth: number, ellipsis = "…"): string {
  if (maxWidth <= 0) return "";
  if (visibleWidth(text) <= maxWidth) return text;

  const ellW = visibleWidth(ellipsis);
  const budget = Math.max(0, maxWidth - ellW);
  let out = "";
  let col = 0;
  let sawAnsi = false;
  let i = 0;

  while (i < text.length) {
    if (text[i] === "\x1b") {
      ANSI_RE.lastIndex = i;
      const m = ANSI_RE.exec(text);
      if (m && m.index === i) {
        out += m[0];
        sawAnsi = true;
        i += m[0].length;
        continue;
      }
    }
    const cp = text.codePointAt(i)!;
    const ch = String.fromCodePoint(cp);
    const w = charWidth(cp);
    if (col + w > budget) break;
    out += ch;
    col += w;
    i += ch.length;
  }

  return out + (ellW <= maxWidth ? ellipsis : "") + (sawAnsi ? "\x1b[0m" : "");
}

export function wrapTextWithAnsi(text: string, maxWidth: number): string[] {
  const limit = Math.max(1, maxWidth);
  const leadingAnsi = text.match(/^((?:\x1b\[[0-?]*[ -/]*[@-~])+)/)?.[1] ?? "";
  const trailingReset = leadingAnsi ? "\x1b[0m" : "";
  const plain = stripVTControlCharacters(text);

  const paragraphs = plain.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push("");
      continue;
    }
    let cur = "";
    let curW = 0;
    for (const word of words) {
      const wW = visibleWidth(word);
      if (!cur) {
        if (wW <= limit) {
          cur = word;
          curW = wW;
        } else {
          // Hard-split single overlong token
          let chunk = "";
          let chunkW = 0;
          for (const ch of word) {
            const cw = charWidth(ch.codePointAt(0) ?? 0);
            if (chunkW + cw > limit && chunk) {
              lines.push(leadingAnsi + chunk + trailingReset);
              chunk = ch;
              chunkW = cw;
            } else {
              chunk += ch;
              chunkW += cw;
            }
          }
          cur = chunk;
          curW = chunkW;
        }
      } else if (curW + 1 + wW <= limit) {
        cur += " " + word;
        curW += 1 + wW;
      } else {
        lines.push(leadingAnsi + cur + trailingReset);
        cur = word;
        curW = wW;
      }
    }
    if (cur) lines.push(leadingAnsi + cur + trailingReset);
  }
  return lines.length ? lines : [""];
}

export function matchesKey(data: string, keyName: string): boolean {
  switch (keyName) {
    case "escape":
      return data === "\x1b" || data === "\x1b[27u" || data === "\x1b[27;1u";
    case "ctrl+c":
      return data === "\x03" || data === "\x1b[99;5u";
    case "enter":
      return data === "\r" || data === "\n" || data === "\x1b[13u" || data === "\x1b[13;1u";
    case "space":
      return data === " " || data === "\x1b[32u" || data === "\x1b[32;1u";
    case "tab":
      return data === "\t" || data === "\x1b[9u" || data === "\x1b[9;1u";
    case "backspace":
      return data === "\x7f" || data === "\x08" || data === "\x1b[127u";
    case "up":
      return data === "\x1b[A" || data === "\x1bOA" || data === "\x1b[1;1A";
    case "down":
      return data === "\x1b[B" || data === "\x1bOB" || data === "\x1b[1;1B";
    case "right":
      return data === "\x1b[C" || data === "\x1bOC" || data === "\x1b[1;1C";
    case "left":
      return data === "\x1b[D" || data === "\x1bOD" || data === "\x1b[1;1D";
    default:
      return data === keyName;
  }
}
