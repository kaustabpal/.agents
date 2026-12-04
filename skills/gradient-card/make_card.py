#!/usr/bin/env python3
"""make_card.py - build a 'gradient card' for X/social posts.

Two modes:
  chart   grouped vertical bar chart card (custom data) on the gradient card
  image   place a user image/screenshot on top of the gradient card

Style (from caliperdynamics.com branding): gradient border
(red -> orange -> magenta -> blue); title font Silkscreen; body font Archivo;
round card corners; dark / light panel; square / 16:9 / custom size.

Examples
--------
# chart
python3 make_card.py chart -o card.svg --size 1600x900 --mode dark \
  --title "Distribution of languages in the vocabulary" \
  --subtitle "Qwen4 35B A3B - Amazon Ergo - Inkling 2 Mini" \
  --categories "Latin,CJK,Cyrillic,Arabic,Indic,Thai,Hebrew" \
  --series "Qwen4-35B-A3B:#7C5CFF,Amazon Ergo:#FF9900,Inkling 2 Mini:#0155BF" \
  --values "55.71,63.41,58.43;26.51,10.98,14.16;7.49,7.28,6.72;3.55,5.16,5.16;1.03,6.48,7.73;2.31,0.87,0.37;0.21,0.76,0.92"

# image (a screenshot on the gradient card)
python3 make_card.py image shot.png -o card.svg --size 1600x900 --mode dark --fit contain

# add --png <out.png> to rasterize the SVG with Chrome headless in the same call.
"""
import argparse
import base64
import mimetypes
import os
import pathlib
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
FONTS = HERE / "fonts"

FONT_TITLE = "Silkscreen"
FONT_BODY = "Archivo"
RAD = 30
BORDER = 38

PANEL = {
    "dark": {
        "panel": "#1e1e1e",
        "inner": "#2a2a2a",
        "title": "#f5f5f5",
        "sub": "#9a9a9a",
        "tick": "#8a8a8a",
        "grid": "#333333",
        "axis": "#4a4a4a",
        "cat": "#e6e6e6",
        "val": "#ffffff",
        "xtitle": "#9a9a9a",
        "leg": "#d5d5d5",
    },
    "light": {
        "panel": "#ffffff",
        "inner": "#ececec",
        "title": "#111111",
        "sub": "#666666",
        "tick": "#999999",
        "grid": "#ececec",
        "axis": "#cccccc",
        "cat": "#222222",
        "val": "#333333",
        "xtitle": "#888888",
        "leg": "#333333",
    },
}

GRAD = (
    '<linearGradient id="bord" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#ff4056"/><stop offset="0.33" stop-color="#ff8a3d"/>'
    '<stop offset="0.66" stop-color="#c04fff"/><stop offset="1" stop-color="#3b5bfd"/>'
    "</linearGradient>"
)


def load_font(family: str) -> str:
    path = FONTS / f"{family}.woff2"
    if not path.exists():
        sys.stderr.write(f"font not found: {path}\n")
        return ""
    return base64.b64encode(path.read_bytes()).decode()


def font_style() -> str:
    silk = load_font("Silkscreen")
    arch = load_font("Archivo")
    return (
        "<style>"
        f"@font-face{{font-family:'Silkscreen';src:url(data:font/woff2;base64,{silk}) "
        "format('woff2');font-weight:700;font-display:swap}}"
        f"@font-face{{font-family:'Archivo';src:url(data:font/woff2;base64,{arch}) "
        "format('woff2');font-weight:400 700;font-display:swap}}"
        "</style>"
    )


def size_of(spec: str):
    if spec == "square":
        return 1600, 1600
    if spec == "16x9":
        return 1600, 900
    if spec == "wide":
        return 1600, 1000
    w, h = spec.lower().split("x")
    return int(w), int(h)


def number(text: str) -> float:
    try:
        return float(text)
    except ValueError:
        sys.stderr.write(f"expected a number, got '{text}'\n")
        sys.exit(2)


def html(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def wrapper(width: int, height: int, mode: str, inner_svg: str, extra_defs: str = "") -> str:
    c = PANEL[mode]
    out = []
    out.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'font-family="{FONT_BODY}">'
    )
    out.append(f"<defs>{font_style()}{GRAD}{extra_defs}</defs>")
    out.append(f'<rect width="{width}" height="{height}" rx="{RAD}" fill="url(#bord)"/>')
    out.append(
        f'<rect x="{BORDER}" y="{BORDER}" width="{width - 2 * BORDER}" '
        f'height="{height - 2 * BORDER}" rx="{RAD}" fill="{c["panel"]}" '
        f'stroke="{c["inner"]}" stroke-width="1"/>'
    )
    out.append(inner_svg)
    out.append("</svg>")
    return "".join(out)


def build_chart(args) -> str:
    width, height = size_of(args.size)
    c = PANEL[args.mode]
    cats = [x.strip() for x in args.categories.split(",") if x.strip()]
    series = []
    for s in args.series.split(","):
        name, col = s.split(":")
        series.append((name.strip(), col.strip()))
    raw_rows = [r for r in args.values.split(";") if r.strip()]
    if len(raw_rows) != len(cats):
        sys.stderr.write(f"values rows ({len(raw_rows)}) != categories ({len(cats)})\n")
        sys.exit(2)
    vals = [[number(x) for x in r.split(",")] for r in raw_rows]
    nseries = len(series)

    axis_x = 150
    left_pad = 26
    bar_w = 40
    bar_gap = 8
    grp_gap = 62
    bar_span = nseries * bar_w + (nseries - 1) * bar_gap
    pitch = bar_span + grp_gap
    y_top = 240
    y_baseline = height - 120
    ymax = 70.0
    plot_h = y_baseline - y_top
    x_end = axis_x + left_pad + (len(cats) - 1) * pitch + bar_span

    parts: list[str] = []

    def add(text: str) -> None:
        parts.append(text)

    if args.title:
        add(
            f'<text x="{axis_x}" y="90" font-family="{FONT_TITLE}" font-size="27" '
            f'font-weight="700" fill="{c["title"]}">{html(args.title)}</text>'
        )
    if args.subtitle:
        add(
            f'<text x="{axis_x}" y="124" font-family="{FONT_BODY}" font-size="15" '
            f'fill="{c["sub"]}">{html(args.subtitle)}</text>'
        )

    sw = 18
    tgap = 9
    itemgap = 40
    ly = 170
    lx = axis_x
    for name, col in series:
        add(f'<rect x="{lx}" y="{ly}" width="{sw}" height="{sw}" rx="4" fill="{col}"/>')
        add(
            f'<text x="{lx + sw + 8}" y="{ly + 16}" font-family="{FONT_BODY}" font-size="16" '
            f'fill="{c["leg"]}">{html(name)}</text>'
        )
        lx += sw + tgap + len(name) * 9.2 + itemgap

    for v in range(0, 71, 10):
        y = y_baseline - v / ymax * plot_h
        add(f'<line x1="{axis_x}" y1="{y:.1f}" x2="{x_end}" y2="{y:.1f}" stroke="{c["grid"]}"/>')
        add(
            f'<text x="{axis_x - 12}" y="{y + 5:.1f}" font-family="{FONT_BODY}" font-size="15" '
            f'fill="{c["tick"]}" text-anchor="end">{v}%</text>'
        )
    add(
        f'<line x1="{axis_x}" y1="{y_baseline}" x2="{x_end}" y2="{y_baseline}" '
        f'stroke="{c["axis"]}" stroke-width="2"/>'
    )
    add(
        f'<line x1="{axis_x}" y1="{y_top}" x2="{axis_x}" y2="{y_baseline}" '
        f'stroke="{c["axis"]}" stroke-width="2"/>'
    )

    defs = []
    gids = []
    for i in range(nseries):
        gid = f"g{i}"
        gids.append(gid)
        color = series[i][1]
        defs.append(
            f'<linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1">'
            f'<stop offset="0" stop-color="{color}"/>'
            f'<stop offset="1" stop-color="{color}" stop-opacity="0.75"/></linearGradient>'
        )
    defs.append(
        '<filter id="sh" x="-40%" y="-12%" width="180%" height="130%">'
        '<feDropShadow dx="0" dy="2" stdDeviation="3" flood-opacity="0.2"/></filter>'
    )
    extra = "".join(defs)

    for i, cat in enumerate(cats):
        gx = axis_x + left_pad + i * pitch
        for j in range(nseries):
            bx = gx + j * (bar_w + bar_gap)
            value = vals[i][j]
            y = y_baseline - value / ymax * plot_h
            add(
                f'<rect x="{bx}" y="{y:.1f}" width="{bar_w}" height="{y_baseline - y:.1f}" '
                f'rx="6" fill="url(#{gids[j]})" filter="url(#sh)"/>'
            )
            add(
                f'<text x="{bx + bar_w / 2}" y="{y - 9:.1f}" font-family="{FONT_BODY}" '
                f'font-size="14" font-weight="700" fill="{c["val"]}" text-anchor="middle">'
                f"{value:.2f}%</text>"
            )
        add(
            f'<text x="{gx + bar_span / 2}" y="{y_baseline + 34}" font-family="{FONT_BODY}" '
            f'font-size="18" font-weight="600" fill="{c["cat"]}" text-anchor="middle">'
            f"{html(cat)}</text>"
        )
    add(
        f'<text x="{axis_x + (x_end - axis_x) / 2}" y="{y_baseline + 66}" '
        f'font-family="{FONT_BODY}" font-size="13" fill="{c["xtitle"]}" text-anchor="middle">'
        f"{html(args.xlabel)}</text>"
    )
    return wrapper(width, height, args.mode, "".join(parts), extra_defs=extra)


def build_image(args) -> str:
    width, height = size_of(args.size)
    c = PANEL[args.mode]
    img = pathlib.Path(args.image).resolve()
    mime = mimetypes.guess_type(img.name)[0] or "image/png"
    b64 = base64.b64encode(img.read_bytes()).decode()
    pad = args.padding
    inner_x = BORDER + pad
    inner_y = BORDER + pad
    inner_w = width - 2 * (BORDER + pad)
    inner_h = height - 2 * (BORDER + pad)
    fit = "xMidYMid meet" if args.fit == "contain" else "xMidYMid slice"
    parts: list[str] = []

    def add(text: str) -> None:
        parts.append(text)

    ty = BORDER + 46
    if args.title:
        add(
            f'<text x="{width / 2}" y="{ty}" font-family="{FONT_TITLE}" font-size="26" '
            f'font-weight="700" fill="{c["title"]}" text-anchor="middle">{html(args.title)}</text>'
        )
    if args.subtitle:
        add(
            f'<text x="{width / 2}" y="{ty + 30}" font-family="{FONT_BODY}" font-size="14" '
            f'fill="{c["sub"]}" text-anchor="middle">{html(args.subtitle)}</text>'
        )
    add(
        f'<clipPath id="imgclip"><rect x="{inner_x}" y="{inner_y}" width="{inner_w}" '
        f'height="{inner_h}" rx="{args.image_radius}"/></clipPath>'
    )
    add('<g clip-path="url(#imgclip)">')
    add(
        f'<image href="data:{mime};base64,{b64}" x="{inner_x}" y="{inner_y}" '
        f'width="{inner_w}" height="{inner_h}" preserveAspectRatio="{fit}"/>'
    )
    add("</g>")
    add(
        f'<rect x="{inner_x}" y="{inner_y}" width="{inner_w}" height="{inner_h}" '
        f'rx="{args.image_radius}" fill="none" stroke="{c["inner"]}" stroke-width="1.5"/>'
    )
    return wrapper(width, height, args.mode, "".join(parts))


def to_png(svg_path, width: int, height: int, out_png: str) -> None:
    chrome = os.environ.get(
        "CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    )
    profile = tempfile.mkdtemp()
    cmd = [
        chrome,
        "--headless",
        "--disable-gpu",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        f"--window-size={width},{height}",
        f"--user-data-dir={profile}",
        "--no-first-run",
        "--no-default-browser-check",
        f"--screenshot={out_png}",
        f"file://{pathlib.Path(svg_path).resolve()}",
    ]
    subprocess.run(cmd, check=True)
    print(f"png: {out_png}")


def main() -> None:
    ap = argparse.ArgumentParser(description="Build a gradient card (chart or image).")
    sub = ap.add_subparsers(dest="kind", required=True)

    ch = sub.add_parser("chart")
    ch.add_argument("-o", required=True)
    ch.add_argument("--size", default="1600x900")
    ch.add_argument("--mode", default="dark", choices=["dark", "light"])
    ch.add_argument("--title")
    ch.add_argument("--subtitle")
    ch.add_argument("--categories", required=True)
    ch.add_argument("--series", required=True)
    ch.add_argument("--values", required=True)
    ch.add_argument("--xlabel", default="% of vocabulary (excluding special tokens)")
    ch.add_argument("--png")

    im = sub.add_parser("image")
    im.add_argument("image")
    im.add_argument("-o", required=True)
    im.add_argument("--size", default="1600x900")
    im.add_argument("--mode", default="dark", choices=["dark", "light"])
    im.add_argument("--fit", default="contain", choices=["contain", "cover"])
    im.add_argument("--padding", type=int, default=28)
    im.add_argument("--image-radius", type=int, default=16)
    im.add_argument("--title")
    im.add_argument("--subtitle")
    im.add_argument("--png")

    args = ap.parse_args()
    if args.kind == "chart":
        svg = build_chart(args)
    else:
        svg = build_image(args)
    pathlib.Path(args.o).write_text(svg)
    print(f"svg: {args.o}")
    out_png = getattr(args, "png", None)
    if out_png:
        width, height = size_of(args.size)
        to_png(args.o, width, height, out_png)


if __name__ == "__main__":
    main()
