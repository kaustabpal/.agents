# @caliper/pi — Caliper Pi agent config

Self-contained Pi config for Kaustab's Pi coding agent. These extensions and
prompts were **forked from [`@adrianapan/pikit`](https://github.com/adrianapan/pikit)
(MIT)** and made independent of the upstream package, so `pikit` no longer has
to be installed.

## What's here

- **Extensions** (loaded as a Pi package): `styled-outputs`, `footer`,
  `artifacts`, `chat-input`, `spinners`, `startup`, `llm-council`, `env-loader`.
- **Prompts**: `handoff.md`, `pickup.md`.

Every extension reads its user config from `~/.pi/agent/configs/<name>.json` and
its runtime dependencies from this package's `node_modules`, so it does not
depend on pikit at runtime. The `footer` extension gracefully no-ops the
segments for extensions that are not loaded (chat-mode, plan-mode, caveman).

## Dependencies

Runtime packages imported by the extensions live in `dependencies` and are
installed into this directory:

```sh
npm install
```

Only `artifacts` pulls third-party npm packages (`diff2html`, `highlight.js`,
`marked`). Host-provided packages (Pi itself, `typebox`) are declared as
`peerDependencies` with `"*"` so the Pi extension loader maps them to its own
copies and no duplicate-module warning is emitted.

## Setup

Reference this directory as a **local package source** in
`~/.pi/agent/settings.json`:

```json
"packages": [
  "...other packages...",
  "/Users/kaustab/.agents/pi"
]
```

Then remove the old `npm:@adrianapan/pikit` entry and uninstall it. On other
machines, clone `.agents` and run `npm install` inside `pi/` before starting Pi.

## Upstream

This is a fork. Configuration decisions for the extensions themselves (colors,
segments, council members, etc.) still follow the conventions documented in the
upstream project. Periodically diff against `@adrianapan/pikit` to pick up
upstream fixes.
