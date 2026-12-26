# Pi Wrapped

Run `/wrapped` for your 2-sided cyberpunk engineering trading card powered by your currently selected Pi model. No options or flags needed.

- **Space** flips between the front card and the procedural collector **back** side.
- **S** opens the save picker to export either:
  - **Video (recommended):** a 10-second 30 FPS HD H.264 MP4 showcase (`pi-wrapped-<edition>.mp4`) with separate calm front foil & rotating back prism-spiral animations ready for X (automatically falls back to GIF if `ffmpeg` is not installed).
  - **PNG:** a single lossless 2280 × 1620 front + back spread (`pi-wrapped-<edition>.png`).
  Files save to your Downloads folder (or Desktop / current directory if no Downloads folder exists; override with `PI_WRAPPED_OUT_DIR`).
- **R** refreshes the card with a fresh motif and palette using your active model.
- **P** pauses animation, **Esc** closes.

## Install

Run `pi install .` from this directory and then `/reload` in Pi. For a one-off preview use `pi -e ./index.ts`.

## How it works

1. **Fast incremental scan & cache:** `/wrapped` streams your current-year Pi JSONL session files, skipping `toolResult`, `system`, and internal event payloads. It extracts only scrubbed user prompt excerpts (credentials, paths, URLs, emails, and code blocks stripped, max 240 chars) plus lightweight session metadata (sessions, active days, streaks, tokens, models, tool calls/errors, local hours) into an incremental local cache at `tmp/wrapped-cache.json` (`0600`), invalidated per file by `mtime` and `size`.
2. **Active-model synthesis & dual procedural art:** From that cached digest (with project names omitted for share-safety), `/wrapped` calls your currently selected Pi model (showing a full-card animated glimmer loading screen while generating) to synthesize a grounded, project-agnostic engineering archetype, a share-safe portrait paragraph, and visual direction across **12 front motifs** and **12 curated palettes** with per-seed hue drift and seed-salted candidate shortlists so every user gets a genuinely distinct card. The reverse side renders one of **5 distinct 180° symmetric procedural collector card backs** in the matching palette with clean mirrored corner brackets.
3. **Offline fallback:** If no model or auth is configured, `/wrapped` falls back to local prompt heuristics and the same deterministic procedural renderers.
