import { copyToClipboard, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { copyBlock } from "./picker.js";

export default function (pi: ExtensionAPI) {
  pi.registerCommand("copy-block", {
    description: "Preview and copy a quote or code block, or pass its number",
    handler: (args, ctx) => copyBlock(args, ctx, copyToClipboard, (title, labels, contents) =>
      ctx.ui.custom<string | undefined>((tui, theme, _, done) => {
        let selected = 0, first = 0, offset = 0;
        let expanded = false, listRow = 0, toggleX = 0;
        let count = 1, height = 1, actionRow = 0, maxOffset = 0;
        const choose = (i: number) => {
          selected = Math.max(0, Math.min(labels.length - 1, i));
          offset = 0;
        };
        const scroll = (delta: number) => {
          offset = Math.max(0, Math.min(maxOffset, offset + delta));
        };

        return {
          invalidate() {},
          render(width) {
            const inner = Math.max(1, width - 4);
            const rows = Math.max(5, tui.terminal.rows - (tui.terminal.rows > 14 ? 2 : 0));
            count = expanded ? 0 : Math.min(labels.length, 5, Math.max(0, Math.floor((rows - 7) / 3)));
            if (count) first = Math.max(selected - count + 1, Math.min(first, selected, labels.length - count));
            height = rows - 4 - count - (count ? 1 : 0);
            const older = selected === contents.length;
            const text = older ? "Find blocks in earlier assistant replies." : contents[selected];
            // Display controls safely. The clipboard receives the original text.
            const lines = text.split("\n").flatMap(line =>
              wrapTextWithAnsi(line.replace(/\t/g, "    ").replace(/\p{Cc}/gu, "�"), inner));
            maxOffset = Math.max(0, lines.length - height);
            scroll(0);

            const edge = (s: string) => theme.fg("accent", s);
            const row = (s: string, active = false) => {
              const clipped = truncateToWidth(s, inner);
              const padded = " " + clipped + " ".repeat(Math.max(0, inner - visibleWidth(clipped)) + 1);
              return edge("│") + theme.bg(active ? "selectedBg" : "toolPendingBg", padded) + edge("│");
            };
            const rule = (left: string, right: string) =>
              edge(left + "─".repeat(Math.max(0, width - 2)) + right);
            const range = maxOffset ? ` · rows ${offset + 1}–${offset + height}/${lines.length}` : "";
            const heading = older ? "Earlier replies" : `Preview  ${selected + 1}/${contents.length}${range}`;
            const out = [rule("╭", "╮"), row(edge(theme.bold(heading)) + "   " + title)];
            for (let i = 0; i < height; i++) out.push(row(lines[offset + i] ?? ""));
            if (count) out.push(rule("├", "┤"));
            listRow = out.length;
            for (let i = first; i < first + count; i++) {
              out.push(row(i === selected ? edge("▶ ") + theme.bold(labels[i]) : "  " + labels[i], i === selected));
            }
            actionRow = out.length;
            const action = older ? "[ Open earlier replies ]" : "[ Copy block ]";
            toggleX = action.length + 4;
            const toggle = expanded ? "[ Restore ]" : "[ Expand ]";
            out.push(row(theme.bold(action) + "  " + toggle + " Space · ↑↓ select · Esc cancel", true), rule("╰", "╯"));
            return out.map(line => truncateToWidth(line, width, ""));
          },
          handleInput(key) {
            if (matchesKey(key, "escape") || matchesKey(key, "ctrl+c")) return done(undefined);
            if (matchesKey(key, "enter")) return done(labels[selected]);
            if (matchesKey(key, "space")) expanded = !expanded;
            if (matchesKey(key, "up") || key === "k") choose(selected - 1);
            if (matchesKey(key, "down") || key === "j") choose(selected + 1);
            if (matchesKey(key, "pageUp")) scroll(-height);
            if (matchesKey(key, "pageDown")) scroll(height);
            tui.requestRender();
          },
          handleMouse(event) {
            const { x, y } = event;
            if (event.type === "wheel" && event.wheelDelta) {
              if (y >= listRow && y < actionRow) choose(selected + Math.sign(event.wheelDelta));
              else scroll(event.wheelDelta);
            } else if (event.button === "left" && event.type === "click") {
              if (y >= listRow && y < actionRow) choose(first + y - listRow);
              if (y === actionRow && x >= 2 && x < toggleX - 2) done(labels[selected]);
              if (y === actionRow && x >= toggleX && x < toggleX + (expanded ? 11 : 10)) expanded = !expanded;
            }
            return { handled: true, render: true };
          },
        };
      }, { overlay: true, overlayOptions: { width: "90%" } }),
    ),
  });
}
