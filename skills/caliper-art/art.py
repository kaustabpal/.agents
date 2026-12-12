"""Compose a Caliper illustration brief or finish an image model's raster locally."""

import argparse
from io import BytesIO
from pathlib import Path


SIZES = {"card": (1200, 630), "banner": (1500, 500)}
INKS = ((15, 14, 19), (160, 160, 160), (255, 255, 255))
BAYER = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))


def dimensions(value):
    try:
        w, h = map(int, value.lower().split("x"))
    except ValueError:
        raise argparse.ArgumentTypeError("use WIDTHxHEIGHT, e.g. 1800x600") from None
    if not (64 <= h <= w <= 4096):
        raise argparse.ArgumentTypeError("expected 64 <= height <= width <= 4096")
    return w, h


FIGURES = {
    "none": "An uninhabited scene. No people, faces, hands or mascots.",
    "anonymous": "Keep the human presence anonymous, a simple silhouette without portrait detail.",
    "character": ("Draw each person in fine manga pixels: stepped hair contours, expressive brows, "
                  "minimal facial marks and simple planes of light and silver shadow. "
                  "Give each a distinct appearance and personal style in contemporary clothing."),
    "avatar": "The author has short tousled black hair, thick square glasses and a quiet expression.",
}


def prompt(scene, side, size, figure="none"):
    w, h = size
    people_style = "" if figure == "none" else (
        " Let the cut and fit of each outfit reflect the person and occasion."
        " Draw people on the same fine pixel grid and in the same light as their surroundings."
    )
    empty = "left" if side == "right" else "right"
    space = "half" if w / h >= 2.5 else "third"
    return f"""Draw one original, wordless nocturnal manga illustration in fine pixel art, landscape {w} x {h}.

Set the scene in the present day. Use clean asymmetric framing and crisp silhouettes. Render any buildings, fixtures, vehicles and everyday objects with contemporary forms and materials, even in the background. No retro game styling or sci-fi embellishments.
{scene.strip()}

{FIGURES[figure]}{people_style} Group the detail on the {side}, safely inside the crop. Keep the {empty} {space} almost entirely still, deep charcoal (#0f0e13). Let a few widely spaced dots along the lower plane lead into the scene. Draw only the scene described.

Use delicate one-cell pixel contours on a fine, consistent square grid. Turn curves in tiny steps. Pick out seams and overlapping forms with short broken strokes. Lose the unlit edges in the background. Give distant shapes only faint dotted outlines.

One small, bright light source. Reserve clean white (#ffffff) for the nearest lit planes and narrow rim highlights. Shade in silver grey (#a0a0a0) with regular manga screentone: tight checker patches beside the light, opening into rows of isolated square dots, then bare charcoal. Let this pattern describe the light falling across surfaces. The thumbnail should read as one quiet pool of light in a large dark space.

No text, glyphs, logos, watermark, UI, frame, diagram, chunky sprite outlines, two-tone stencil, smooth gradients, airbrushed glow, random grain, scanlines, or photographic textures."""


def screen(cells):
    """Dither between adjacent inks, keeping the three flat tones clean."""
    ink = bytearray()
    for i, level in enumerate(cells.tobytes()):
        y, x = divmod(i, cells.width)
        t = (BAYER[y % 4][x % 4] + 0.5) / 16
        # Leave a narrow dead band around silver to avoid speckling flat fills.
        if level < 160:
            ink.append(int(level > 24 + t * (152 - 24)))
        else:
            ink.append(1 + int(level > 168 + t * (244 - 168)))
    return bytes(ink)


def finish(args, size):
    try:
        from PIL import Image, ImageOps
    except ImportError:
        raise SystemExit("Finishing requires Python with Pillow. Prompt mode does not.") from None

    if args.output.suffix.lower() != ".png":
        raise ValueError("choose a .png destination")
    w, h = size
    p = args.pixel
    # Whole square cells, clipping only the last partial row/column at the edge.
    grid = ((w + p - 1) // p, (h + p - 1) // p)
    with Image.open(args.source) as src:
        rgba = ImageOps.exif_transpose(src).convert("RGBA")
    gray = Image.new("L", rgba.size, 0)
    gray.paste(rgba.convert("L"), mask=rgba.getchannel("A"))
    x = {"left": 0.0, "center": 0.5, "right": 1.0}[args.anchor]
    method = Image.Resampling.NEAREST if args.nearest else Image.Resampling.BOX
    # Crop at the final aspect ratio, not the rounded grid's aspect ratio.
    crop = ImageOps.fit(gray, size, method=method, centering=(x, 0.5))
    field = Image.new("L", (grid[0] * p, grid[1] * p), 0)
    field.paste(crop)
    cells = field.resize(grid, method)

    dots = Image.frombytes("P", grid, screen(cells))
    dots.putpalette([channel for rgb in INKS for channel in rgb])
    final = dots.resize(field.size, Image.Resampling.NEAREST).crop((0, 0, w, h))
    buf = BytesIO()
    final.save(buf, format="PNG", bits=2, optimize=True)
    data = buf.getvalue()
    if len(data) >= 300_000:
        raise ValueError("over 300 KB: try a larger --pixel setting")
    with Image.open(BytesIO(data)) as check:
        colors = {rgb: count for count, rgb in check.convert("RGB").getcolors(3) or []}
        if check.size != size or colors.keys() != set(INKS):
            raise ValueError("expected charcoal, silver and white: check source tones and crop")
        dark = colors[INKS[0]] / (w * h)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("xb") as out:
        out.write(data)
    print(f"{args.output}: {w}x{h}, {len(data):,} bytes, {dark:.1%} charcoal")
    margin = w // (2 if w / h >= 2.5 else 3)
    quiet = max(final.crop((x, 0, x + margin, h)).histogram()[0]
                for x in (0, w - margin)) / (margin * h)
    if dark < 0.65 or dark > 0.98 or quiet < 0.95:
        print("Review composition: check for busy margins or a lost subject.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    brief = commands.add_parser("prompt", help="print a model-ready prompt")
    brief.add_argument("--scene", required=True, help="one visual metaphor, described as a scene")
    brief.add_argument("--figure", choices=FIGURES, default="none",
                       help="none (default), anonymous silhouette, distinct character or author avatar")
    brief.add_argument("--side", choices=("left", "right"), default="right")
    render = commands.add_parser("finish", help="crop and dither a raw illustration")
    render.add_argument("source", type=Path)
    render.add_argument("-o", "--output", type=Path, required=True)
    render.add_argument("--anchor", choices=("left", "center", "right"), default="center",
                        help="which edge to retain when cropping wide artwork")
    render.add_argument("--pixel", type=int, choices=range(1, 9), default=2)
    render.add_argument("--nearest", action="store_true", help="sample aligned pixel art without averaging")
    for command in (brief, render):
        shape = command.add_mutually_exclusive_group()
        shape.add_argument("--format", choices=SIZES, default="card")
        shape.add_argument("--size", type=dimensions, help="custom WIDTHxHEIGHT")
    args = parser.parse_args()
    size = args.size or SIZES[args.format]
    if args.command == "prompt":
        if not args.scene.strip():
            parser.error("describe the metaphor in --scene")
        print(prompt(args.scene, args.side, size, args.figure))
    else:
        try:
            finish(args, size)
        except (OSError, ValueError) as error:
            parser.error(str(error))


if __name__ == "__main__":
    main()
