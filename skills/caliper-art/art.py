"""Compose a Caliper illustration brief or finish an image model's raster locally."""

import argparse
from io import BytesIO
from pathlib import Path


SIZES = {"card": (1200, 630), "banner": (1500, 500)}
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
    "avatar": "The author has short tousled black hair, thick square glasses and a dark hoodie.",
}


def prompt(scene, side, size, figure="none"):
    w, h = size
    empty = "left" if side == "right" else "right"
    space = "half" if w / h >= 2.5 else "third"
    return f"""Draw one original, wordless editorial illustration in monochrome pixel art, landscape {w} x {h}.

{scene.strip()}

{FIGURES[figure]} Keep the visual metaphor on the {side}, clear of the crop. Let the {empty} {space} fall away into uninterrupted black. One quiet, slightly uncanny moment at night. Preserve the sense of depth with overlap, stark scale differences and one source of light. Draw only the scene described.

Use black (#000000) and paper white (#f4f4f4). Build a bold silhouette from chunky stair-stepped edges and broad unbroken ink shapes. Carve a few sharp wedges of black into the light. Give the focal edge a thin broken white rim. Shade only the turning planes and the reach of the light with a regular checker of square pixels, thinning to isolated dots then absolute black. Let shadow edges disappear. Keep the image legible at thumbnail size.

No text, glyphs, numerals, logo, watermark, interface, border, explanatory diagram, glitch effects, scanlines, color, smooth gray fills, gradients, bloom, blur, or photographic textures."""


def screen(cells):
    """Crush near-black haze and keep highlights solid. Screen only midtones."""
    ink = bytearray()
    for i, level in enumerate(cells.tobytes()):
        y, x = divmod(i, cells.width)
        threshold = 24 + (BAYER[y % 4][x % 4] + 0.5) * (220 - 24) / 16
        ink.append(1 if level > threshold else 0)
    if min(ink) == max(ink):
        raise ValueError("blank result: check source, contrast and crop")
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
    dots.putpalette([0, 0, 0, 244, 244, 244])
    final = dots.resize(field.size, Image.Resampling.NEAREST).crop((0, 0, w, h))
    buf = BytesIO()
    final.save(buf, format="PNG", bits=1, optimize=True)
    data = buf.getvalue()
    if len(data) >= 300_000:
        raise ValueError("over 300 KB: try a larger --pixel setting")
    with Image.open(BytesIO(data)) as check:
        colors = {rgb: count for count, rgb in check.convert("RGB").getcolors(2) or []}
        if check.size != size or colors.keys() != {(0, 0, 0), (244, 244, 244)}:
            raise ValueError("invalid PNG dimensions or palette")
        black = colors[(0, 0, 0)] / (w * h)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("xb") as out:
        out.write(data)
    print(f"{args.output}: {w}x{h}, {len(data):,} bytes, {black:.1%} black")
    margin = w // (2 if w / h >= 2.5 else 3)
    quiet = max(final.crop((x, 0, x + margin, h)).histogram()[0]
                for x in (0, w - margin)) / (margin * h)
    if black < 0.65 or black > 0.98 or quiet < 0.95:
        print("Review composition: check for busy margins or a lost subject.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    brief = commands.add_parser("prompt", help="print a model-ready prompt")
    brief.add_argument("--scene", required=True, help="one visual metaphor, described as a scene")
    brief.add_argument("--figure", choices=FIGURES, default="none",
                       help="omit people unless the metaphor needs a figure")
    brief.add_argument("--side", choices=("left", "right"), default="right")
    render = commands.add_parser("finish", help="crop and dither a raw illustration")
    render.add_argument("source", type=Path)
    render.add_argument("-o", "--output", type=Path, required=True)
    render.add_argument("--anchor", choices=("left", "center", "right"), default="center",
                        help="which edge to retain when cropping wide artwork")
    render.add_argument("--pixel", type=int, choices=range(1, 9), default=3)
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
