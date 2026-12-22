import { copyToClipboard, getSelectListTheme, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Container, SelectList, Text } from "@earendil-works/pi-tui";
import { copyBlock } from "./picker.js";

export default function (pi: ExtensionAPI) {
  pi.registerCommand("copy-block", {
    description: "Pick a quote or code block to copy, or pass its number",
    handler: (args, ctx) => copyBlock(args, ctx, copyToClipboard, (title, labels) =>
      ctx.ui.custom<string | undefined>((tui, theme, _, done) => {
        const list = new SelectList(
          labels.map(label => ({ label, value: label })),
          Math.max(1, Math.min(10, tui.terminal.rows - 6)),
          getSelectListTheme(),
        );
        list.onSelect = item => done(item.value);
        list.onCancel = () => done(undefined);
        const panel = new Container();
        panel.addChild(new Text(theme.fg("accent", theme.bold(title)), 1, 0));
        panel.addChild(list);
        panel.addChild(new Text(theme.fg("muted", "Click or ↑↓ Enter to copy · Esc to cancel"), 1, 0));
        return Object.assign(panel, { handleInput: (key: string) => list.handleInput(key) });
      }, { overlay: true, overlayOptions: { width: "90%" } }),
    ),
  });
}
