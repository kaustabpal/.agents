import type { Theme } from "@earendil-works/pi-coding-agent";
import type { MarkdownTheme } from "@earendil-works/pi-tui";
import { marked } from "marked";

// Keep the native Markdown instance and its streaming cache. Never mutate
// the shared theme used by user messages and thinking blocks.
export function replyTheme(base: MarkdownTheme, active: () => Theme | undefined): MarkdownTheme {
  // Pi wraps label text in the prose foreground before applying the outer
  // style. Recolor that inner span while preserving code and nested links.
  function recolor(text: string, role: "syntaxFunction" | "mdLink") {
    const theme = active();
    return theme?.name === "phosphor-prism"
      ? text.replaceAll(theme.getFgAnsi("text"), theme.getFgAnsi(role))
      : text;
  }
  return {
    ...base,
    bold: text => base.bold(recolor(text, "syntaxFunction")),
    link: text => base.link(recolor(text, "mdLink")),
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
