# Pi Foil

**Your Pi sessions hold enough information about you to say what kind of engineer you are.**

Every late-night refactor, every `"wait, why does that work?"`, every tight test loop — it all adds up to a fingerprint. `/foil` reads your local Pi or Oh My Pi session history and lets you pull your **collectible 2-sided holographic engineering archetype trading card**, complete with unique procedural artwork, a symmetric collector back, and share-ready HD video & PNG exports.

![Pi Foil holographic 2-sided trading card](assets/preview.webp)

---

## Install

Works natively with both **Pi** and **Oh My Pi (`omp`)** — zero harness-specific forks or import rewrites required, and `/foil` won't collide with `omp`'s built-in `/wrapped`.

### Pi

```bash
pi install https://github.com/caliperdynamics/pi-foil
```

Then reload Pi (or open a new session) and pull your card:

```text
/reload
/foil
```

### Oh My Pi (`omp`)

```bash
omp plugin install github:caliperdynamics/pi-foil
```

Or run directly from a local clone:

```bash
git clone https://github.com/caliperdynamics/pi-foil.git
cd pi-foil && npm install
omp -e .
```

Then run `/foil` inside `omp`. Sessions are auto-detected from `~/.pi/agent/sessions` on Pi and `~/.omp/agent/sessions` on Oh My Pi (or `PI_CODING_AGENT_DIR` if set).

No flags, no config, no separate API key — `/foil` uses whatever model you currently have selected.

> **Optional (recommended for video export):** Install [`ffmpeg`](https://ffmpeg.org/) to save crisp 10-second 30 FPS HD MP4 videos with smooth holographic foil & rotating prism-spiral shaders. Without `ffmpeg`, video export falls back automatically to an animated GIF.
>
> ```bash
> # macOS
> brew install ffmpeg
>
> # Ubuntu / Debian
> sudo apt install ffmpeg
> ```

---

## Controls

Inside the `/foil` overlay:

| Key | Action |
| --- | --- |
| `Space` | Flip between the **Front** card and procedural **Back** |
| `S` | Open the save picker — **Video (recommended)** (10s 30 FPS HD MP4) or **PNG** (lossless 2280 × 1620 front + back spread) |
| `R` | Refresh the card with a new motif and palette from your active model |
| `P` | Pause / resume the terminal shader animation |
| `Esc` | Close |

Exports (`pi-foil-<edition>.mp4` / `.png`) save automatically to your Downloads folder (respecting Linux `XDG_DOWNLOAD_DIR`), falling back to Desktop or your current working directory if Downloads does not exist. Set `PI_FOIL_OUT_DIR` to override the output folder.

---

## How it works

1. **Fast incremental local scan:** Streams your current-year Pi / Oh My Pi session JSONL logs while skipping bulky `toolResult`, `system`, and internal event payloads. Only scrubbed user prompt excerpts and lightweight telemetry (sessions, active days, streaks, tokens, models, tool calls/errors, peak hours) are cached locally under your agent's `tmp/foil-cache.json` (`0600`), invalidated per file by `mtime` and `size`.
2. **Share-safe archetype synthesis:** Sends only the scrubbed, project-agnostic digest (no secrets, file paths, URLs, emails, code blocks, or repository names) to your currently selected model to generate a grounded engineering archetype and a publicly shareable portrait of how you think and build. If no model or auth is configured, it falls back cleanly to local heuristics.
3. **Unique procedural front & back artwork:** Combines **12 procedural front motifs** (`cathedral`, `astrolabe`, `topography`, `lattice`, `vortex`, `horizon`, `circuit`, `wavefield`, `portal`, `constellation`, `monolith`, `prism`), **12 curated dark collector palettes** with per-seed hue drift, and **5 distinct 180°-symmetric card-back architectures** rendered natively at full resolution (`1080 × 1500` per card).

---

## Local development

```bash
git clone https://github.com/caliperdynamics/pi-foil.git
cd pi-foil
npm install
npm test
```

Try it locally without installing globally:

```bash
pi -e ./index.ts
# or with Oh My Pi:
omp -e .
```

---

## License

MIT — bundled `Saira` and `Saira Condensed` fonts are licensed under the SIL Open Font License 1.1 (see `fonts/OFL.txt`).
