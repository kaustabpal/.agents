# startup

A startup header for the pi coding agent. Displays a three-column welcome box at session start showing the pi logo, loaded configuration counts, and quick keyboard shortcuts.

<img alt="preview" src="https://github.com/user-attachments/assets/18d9730b-7df1-48a5-b91e-404454bcb06f" />

## Features

- **Pi logo**: ASCII art rendered in the accent colour
- **Loaded counts**: Reports how many extensions, skills, MCP configs, prompt templates, and context files are active
- **Quick tips**: Inline keyboard shortcut reminders
- **Version banner**: Agent version shown in the top border
- **Responsive layout**: Shortcuts hide below 70 columns. The panel hides below 44 columns.
- **Orbital mark**: Three hexagons in the theme’s accent, warning and error colors

## What it shows

| Column | Content |
|--------|---------|
| Left | Pi ASCII art logo |
| Centre | Counts of extensions, skills, MCP configs, prompt templates, and context files |
| Right | Keyboard shortcuts |

The `toggle chat mode` and `toggle plan mode` tips only render when the corresponding `chat-mode` / `plan-mode` extension is actually loaded (detected the same way the footer does — via the `__chatMode` / `__planMode` globals those extensions set). If the modes aren't installed, those two tips are omitted so the header never advertises a shortcut that is unbound.

## Loaded counts discovery

The extension counts what is active via pi's command registry and standard pi paths:

| Type | Source |
|------|--------|
| Models | `~/.pi/agent/settings.json`, `<cwd>/.pi/settings.json` (`enabledModels`) |
| Context files | `~/.pi/agent/AGENTS.md`, `~/.claude/AGENTS.md`, `<cwd>/AGENTS.md`, `<cwd>/CLAUDE.md`, `<cwd>/.pi/AGENTS.md` |
| Extensions | `~/.pi/agent/settings.json`, `<cwd>/.pi/settings.json` (each package's `package.json` `pi.extensions` manifest — glob-expanded, with `!`/`+`/`-` overrides — under `npm/node_modules/<name>` and `git/<host>/<path>`, user + project scope; packages with no manifest fall back to a convention `extensions/` dir; object-form entries may additionally filter via an `extensions` array, where `[]` disables all), plus local dirs `~/.pi/agent/extensions/`, `<cwd>/.pi/extensions/`, `<cwd>/extensions/` (smart discovery: flat `.ts`/`.js` files and `index.ts` subdirs, mirroring pi's `collectAutoExtensionEntries`) |
| Skills | pi command registry — `pi.getCommands()` with `source: "skill"` (local + package-installed) |
| Prompt templates | pi command registry — `pi.getCommands()` with `source: "prompt"` (local + package-installed) |
| MCP servers | `~/.pi/agent/configs/mcp.json` |
