# Pi Wrapped

Run `/wrapped` for your 2-sided cyberpunk engineering trading card powered by your currently selected Pi model. No options or flags needed.

- **Space** flips between the front card and the procedural collector **back** side.
- **S** saves the current side as a 1080 × 1500 PNG in Downloads (`pi-wrapped-<edition>.png` for front, `pi-wrapped-<edition>-back.png` for back).
- **A** saves the standalone 1080 × 1500 procedural artwork.
- **R** remixes the card with your active model.
- **C** copies the card as text, **P** pauses animation, **Esc** closes.

## Install

Run `pi install .` from this directory and then `/reload` in Pi. For a one-off preview use `pi -e ./index.ts`.

## How it works

1. **Fast incremental scan & cache:** `/wrapped` streams your current-year Pi JSONL session files, skipping `toolResult`, `system`, and internal event payloads. It extracts only scrubbed user prompt excerpts (credentials, paths, URLs, emails, and code blocks stripped, max 240 chars) plus lightweight session metadata (sessions, active days, streaks, tokens, models, tool calls/errors, local hours) into an incremental local cache at `tmp/wrapped-cache.json` (`0600`), invalidated per file by `mtime` and `size`.
2. **Active-model synthesis & dual procedural art:** From that cached digest (with project names omitted for share-safety), `/wrapped` calls your currently selected Pi model (showing a full-card animated glimmer loading screen while generating) to synthesize a grounded, project-agnostic engineering archetype (e.g., *Systems Architect*, *Iterative Tinkerer*, *Systems Logician*, *Stack Strategist*), a share-safe portrait paragraph, and visual direction across **12 front motifs** (`cathedral`, `astrolabe`, `topography`, `lattice`, `vortex`, `horizon`, `circuit`, `wavefield`, `portal`, `constellation`, `monolith`, `prism`) and **12 curated palettes** with per-seed hue drift and seed-salted candidate shortlists so every user gets a genuinely distinct card. The reverse side renders one of **5 distinct 180° symmetric procedural collector card backs** in the matching palette and edition. Pressing **R** rotates to a fresh motif and palette.
3. **Offline fallback:** If no model or auth is configured, `/wrapped` falls back to local prompt heuristics and the same deterministic procedural renderers.
