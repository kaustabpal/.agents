import type { Theme } from "@earendil-works/pi-coding-agent";
import type { MarkdownTheme } from "@earendil-works/pi-tui";
import { marked } from "marked";

// Keep the native Markdown instance and its streaming cache. Never mutate
// the shared theme used by user messages and thinking blocks.
export function replyTheme(base: MarkdownTheme, active: () => Theme | undefined): MarkdownTheme {
  return {
    ...base,
    bold(text) {
      const theme = active();
      // Pi has already colored prose inside strong spans. Replace only that
      // foreground, leaving headings, nested code and links in their own colors.
      if (theme?.name === "phosphor-prism") {
        text = text.replaceAll(theme.getFgAnsi("text"), theme.getFgAnsi("syntaxFunction"));
      }
      return base.bold(text);
    },
    listBullet(marker) {
      return base.listBullet(active()?.name === "phosphor-prism" ? marker.replace(/^[-*+]/, "•") : marker);
    },
  };
}

// Older Pi replies used “Source: Publisher (URL)”. Only convert a complete,
// trailing prose citation. Pi handles OSC 8 and the visible URL fallback.
export function compactSources(markdown: string): string {
  if (!markdown.includes("Source: ")) return markdown;
  const blocks = marked.lexer(markdown);
  if (blocks.map(block => block.raw).join("") !== markdown) return markdown;
  return blocks.map(block => {
    if (block.type !== "paragraph") return block.raw;
    const [label, link, end] = block.tokens.slice(-3);
    if (label?.type !== "text" || link?.type !== "link" || end?.type !== "text" ||
        !/^\)\.?$/.test(end.raw) || link.raw !== link.href || !/^https?:\/\/[^\s<>\\]+$/.test(link.href)) return block.raw;
    const match = /(?:^|\s)Source: ([\p{L}\p{N}][\p{L}\p{N} .&’'-]{0,79}) \($/u.exec(label.raw);
    if (!match) return block.raw;
    const suffix = "Source: " + match[1] + " (" + link.raw + end.raw;
    if (!block.raw.endsWith(suffix)) return block.raw;
    const body = block.raw.slice(0, -suffix.length).trimEnd();
    return (body ? body + " " : "") + "[" + match[1] + "](<" + link.href + ">)" + end.raw.slice(1);
  }).join("");
}
