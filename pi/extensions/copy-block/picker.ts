import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { marked } from "marked";

type Block = { kind: string; text: string };

function extract(markdown: string): Block[] {
  const blocks: Block[] = [];
  marked.walkTokens(marked.lexer(markdown), token => {
    if (token.type !== "code" && token.type !== "blockquote") return;
    if (!token.text.trim()) return;
    const kind = token.type === "blockquote" ? "Quote" : token.lang?.split(/\s+/)[0] || "Code";
    blocks.push({ kind, text: token.text });
  });
  return blocks;
}

function preview(value: string, limit: number) {
  const clean = value.replace(/[\p{Cc}\s]+/gu, " ").trim();
  const chars = Array.from(clean);
  return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : clean;
}

export async function copyBlock(
  args: string,
  ctx: ExtensionCommandContext,
  copy: (text: string) => Promise<void>,
  select: (title: string, labels: string[], contents: string[]) => Promise<string | undefined>,
) {
  const number = args.trim();
  if (number && !/^[1-9]\d*$/.test(number)) {
    return ctx.ui.notify("Use /copy-block or /copy-block 2", "warning");
  }

  let age = 0;
  for (const entry of ctx.sessionManager.getBranch().slice().reverse()) {
    if (entry.type !== "message" || entry.message.role !== "assistant") continue;
    const parts = entry.message.content.filter(part => part.type === "text");
    if (!parts.length) continue;
    const blocks = parts.flatMap(part => extract(part.text));
    const source = age === 0 ? "latest reply" : `${age} ${age === 1 ? "reply" : "replies"} back`;
    age++;
    if (!blocks.length) continue;

    let index = Number(number) - 1;
    if (!number) {
      const labels = blocks.map(({ kind, text }, i) =>
        `${i + 1}. ${preview(kind, 18)} · ${preview(text, 80)}`);
      const older = "Earlier replies…";
      const choice = await select(`Copy from ${source}`, [...labels, older], blocks.map(block => block.text));
      if (choice === older) continue;
      if (!choice) return;
      index = labels.indexOf(choice);
    }
    const block = blocks[index];
    if (!block) return ctx.ui.notify(`Choose a block from 1 to ${blocks.length} (${source})`, "warning");
    try {
      await copy(block.text);
      ctx.ui.notify(`Copied block ${index + 1} from ${source}`, "info");
    } catch (error) {
      ctx.ui.notify(`Copy failed: ${error instanceof Error ? error.message : String(error)}`, "error");
    }
    return;
  }
  ctx.ui.notify("No more quotes or code blocks in assistant replies", "info");
}
