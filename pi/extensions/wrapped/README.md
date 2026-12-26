# Pi Wrapped

Run `/wrapped` for your 2-sided cyberpunk trading card powered by your currently selected Pi model. No options or flags needed.

- **Space** flips between the front trading card and the **SWOT** back side.
- **S** saves the current side as a 1080 × 1500 PNG in Downloads (front and back share the same edition ID).
- **A** saves the standalone 1008 × 528 generative print.
- **R** remixes the card with your active model.
- **E** toggles art weights / session telemetry on the front, or attribute notes on the back.
- **C** copies the card as text, **P** pauses animation, **↑ / ↓** scroll, **Esc** closes.

## Install

Run `pi install .` from this directory and then `/reload` in Pi. For a one-off preview use `pi -e ./index.ts`.

## How it works

1. **Fast incremental scan & cache:** `/wrapped` streams your current-year Pi JSONL session files, skipping `toolResult`, `system`, and internal event payloads. It extracts only scrubbed user prompt excerpts (credentials, paths, URLs, emails, and code blocks stripped, max 240 chars) plus lightweight session metadata (sessions, active days, streaks, tokens, models, projects, tool calls/errors, local hours) into an incremental local cache at `tmp/wrapped-cache.json` (`0600`), invalidated per file by `mtime` and `size`.
2. **Active-model synthesis & programmatic art:** From that cached digest, `/wrapped` calls your currently selected Pi model (showing a full-card animated glimmer loading screen while generating) to synthesize your engineering archetype (e.g., *Systems Architect*, *Rapid Tinkerer*, *Signal Logician*), a personal archetype paragraph, 4 compass diamond stat scores (`CUR`, `PRC`, `ART`, `ITR`), a grounded 4-part SWOT, and visual direction across 6 programmatic full-art motifs (`cathedral`, `astrolabe`, `topography`, `lattice`, `vortex`, `horizon`) and 5 collector palettes (`cyberpunk`, `solar-noir`, `jade-circuit`, `ultraviolet`, `glacial-forge`). The result is cached under `tmp/wrapped-designs` (`0600`) keyed by model and session fingerprint so reopening `/wrapped` is instant.
3. **Offline fallback:** If no model or auth is configured, `/wrapped` falls back to local prompt heuristics and the same deterministic procedural renderer.
