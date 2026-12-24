import { Text, getKeybindings, stripTerminalSequences, type Component } from "@earendil-works/pi-tui";
import type { Theme } from "@earendil-works/pi-coding-agent";

interface Call {
  name: string;
  status: string;
  args?: string;
  cost?: number;
}

function summary(call: Call): string {
  const name = call.name;
  if (!call.args) return name;
  try {
    const args = JSON.parse(call.args);
    const terms = args?.findText ?? args?.queries;
    if (Array.isArray(terms)) return name + " · " + terms.length + (terms.length === 1 ? " search term" : " search terms");
  } catch { /* Pi can truncate a nested argument preview. */ }
  return name;
}

// Preserve the native component across expand/collapse, including its timer and syntax cache.
const original = new WeakMap<Component, Component>();
export function compactRenderer(name: string, renderer: (...args: any[]) => Component | undefined, result: boolean) {
  return (...args: any[]) => {
    const ctx = args.at(-1);
    const theme: Theme = args.at(-2);
    const previous = ctx.lastComponent;
    args[args.length - 1] = { ...ctx, lastComponent: original.get(previous) ?? previous };
    const native = renderer(...args);
    if (!native || ctx.expanded || ctx.isError) return native;
    const key = getKeybindings().getKeys("app.tools.expand")[0] ?? "ctrl+o";
    const hint = theme.fg("dim", key + " to expand");
    const rows: string[] = [];
    if (!result) {
      if (name !== "codemode" || typeof args[0]?.code !== "string") return native;
      rows.push(theme.fg("toolTitle", theme.bold("codemode")));
    } else {
      const details = args[0].details;
      if (name === "codemode") {
        const calls: Call[] = details?.calls ?? [];
        if (calls.some(c => c.status === "error" || c.status === "cancelled")) return native;
        if (calls.length > 3) rows.push(theme.fg("dim", "+" + (calls.length - 3) + " earlier calls"));
        for (const call of calls.slice(-3)) {
          rows.push(theme.fg("muted", (call.status === "running" ? "… " : "") + summary(call)));
        }
        const cost = calls.reduce((sum, c) => sum + (c.cost ?? 0), 0);
        const info = [ctx.isPartial ? "Running…" : "Arguments and output"];
        if (ctx.durationMs != null) info.push((ctx.durationMs / 1000).toFixed(1) + "s");
        if (cost) info.push("$" + cost.toPrecision(3));
        rows.push(theme.fg("dim", info.join(" · ")) + " · " + hint);
        if (details?.fullOutputPath) rows.push(theme.fg("dim", "Full output: " + details.fullOutputPath));
      } else {
        if (ctx.isPartial || details?.error || details?.urlCount !== 1 || !details.title ||
            details.hasImage || details.imageCount || details.prompt || details.duration != null) return native;
        rows.push(theme.fg("muted", stripTerminalSequences(String(details.title)).replace(/\s+/g, " ").trim()));
        const count = details.totalChars?.toLocaleString("en-US");
        rows.push(theme.fg("dim", (count ? count + " chars · " : "") + (details.truncated ? "truncated · " : "")) + hint);
      }
    }
    const compact = new Text(rows.join("\n"), 0, 0);
    original.set(compact, native);
    return compact;
  };
}
