---
name: gradient-card
description: Build branded "gradient card" images for X/social posts. Use to (a) render a grouped bar-chart card from data, or (b) place a user-provided image/screenshot on top of a red-orange-magenta-blue gradient card. Uses the caliperdynamics.com branding (Silkscreen title font, Archivo body font, dark or light panel, round corners) and renders to exact-size PNG via Chrome headless. Use when the user wants a polished on-brand plot card or wants a screenshot wrapped in a branded card for posting.
---

# Gradient card (branded plot card)

Builds a branded card image in two modes:

- **chart** — a grouped vertical bar chart from data, wrapped in the gradient card.
- **image** — a screenshot/image you supply, composited on top of the gradient card.

Style is fixed to the caliperdynamics.com brand: gradient border
(red `#ff4056` → orange `#ff8a3d` → magenta `#c04fff` → blue `#3b5bfd`),
**Silkscreen** for the title (the site's pixel/logo font), **Archivo** for all
body text, round corners, and a dark (`#1e1e1e`) or light panel. Both fonts are
bundled as woff2 in `fonts/` and embedded into the SVG as data URIs, so the PNG
renders them without them being installed.

## Run in this skill dir

The generator is `./make_card.py` (script is relative to the skill dir).

### Chart mode

```bash
python3 make_card.py chart -o card.svg --size 1600x900 --mode dark \
  --title "Distribution of languages in the vocabulary" \
  --subtitle "Qwen4 35B A3B - Amazon Ergo - Inkling 2 Mini" \
  --categories "Latin,CJK,Cyrillic,Arabic,Indic,Thai,Hebrew" \
  --series "Qwen4-35B-A3B:#7C5CFF,Amazon Ergo:#FF9900,Inkling 2 Mini:#0155BF" \
  --values "55.71,63.41,58.43;26.51,10.98,14.16;7.49,7.28,6.72;3.55,5.16,5.16;1.03,6.48,7.73;2.31,0.87,0.37;0.21,0.76,0.92"
```

- `--categories` comma list (x-axis labels).
- `--series` `Name:#hex` comma list (one bar per series, in order).
- `--values` `;`-separated rows, one row per category, `,`-separated values per series.

### Image mode (screenshot on the gradient card)

```bash
python3 make_card.py image shot.png -o card.svg --size 1600x900 --mode dark \
  --fit contain --padding 28
```

- `--fit contain` fits the whole image inside the panel; `cover` fills it (cropped).
- `--padding` insets the image from the gradient frame; `--image-radius` rounds it.

### Common options (both modes)

- `--size square|16x9|wide|WxH` (default `1600x900`).
- `--mode dark|light` (default `dark`).
- `--title` / `--subtitle` (Silkscreen title, Archivo subtitle).
- `--png <out.png>` to also rasterize the SVG with Chrome headless at the exact
  size in the same call. Set `CHROME` env var to override the Chrome binary.

## Rendering to PNG

The generator writes an SVG (+ PNG if `--png`). For crisp, exact-size output,
it shells out to Chrome headless:

```
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
python3 make_card.py chart ... --png card.png
```

Chrome is the recommended renderer — it honors the embedded fonts, gradients
and drop shadows at exact dimensions. `qlmanage`/QuickLook crops and drops the
embedded fonts, so do not use it.

## Notes

- Brand colors for the series are arbitrary hex; pass them in `--series`.
  Reference palette: Qwen4 violet `#7C5CFF`, Amazon orange `#FF9900`,
  Inkling cobalt `#0155BF`.
- Cards are ~1600px wide by default; bump `--size` for higher-res (e.g.
  `2000x1125` or `3200x3200`) if posting large.
- The bar y-axis is a fixed linear 0–70% scale (used for the vocab chart). For
  other data adjust `ymax` in `make_card.py` (`build_chart`) or accept the 70% cap.
