# Orbital Lattice header

The Pi version and twelve-cell lattice sit above the loaded counts and active shortcuts. Counts and shortcuts share column starts. The six counts wrap into three, two or one column as space narrows. The lattice hides below 50 columns and the header hides below 24. Chat and plan shortcuts appear only when their extensions are loaded.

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
