"""Compose a Caliper illustration brief or finish an image model's raster locally."""

import argparse
import json
from io import BytesIO
from pathlib import Path

import studio


SIZES = {"card": (1200, 630), "banner": (1500, 500), "photo": (1200, 900)}
INKS = ((15, 14, 19), (160, 160, 160), (255, 255, 255))
BAYER = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))


# Fixed scenes in the recurring Caliper city. `--scene-type` picks one; if used,
# `--scene` supplies the extra, visible detail that makes this card specific.
SCENES = {
    "bridge": "A pedestrian bridge with a concrete parapet and a repeating baluster-and-rail railing recedes in one-point perspective toward a dense city skyline of towers under a single full moon. A large rounded arch behind the walkway frames the skyline and the moon. Moonlight catches the deck and the distant towers fall back into charcoal.",
    "dead-end": "A narrow, quiet street ends at a blank brick wall with a chain-link fence, no opening and no way forward. A single dim lamp high on the wall throws one pool of light onto the concrete. The rest of the alley recedes into charcoal. A dead end, nothing ahead.",
}


def dimensions(value):
    try:
        w, h = map(int, value.lower().split("x"))
    except ValueError:
        raise argparse.ArgumentTypeError("use WIDTHxHEIGHT, e.g. 1800x600") from None
    if not (64 <= h <= 4096 and 64 <= w <= 4096):
        raise argparse.ArgumentTypeError("each side must be 64 to 4096 pixels")
    return w, h


CALIPER = (
    "Caliper is a young Indian ML engineer, lean, seven heads tall when standing. "
    "Solid charcoal hair with short uneven spikes and a jagged fringe, tapered face, short chin. "
    "Thick square charcoal frames. Plain, clear lenses, no glint, sparkle, star or lens flare. "
    "Flat white face, short line for the mouth, small dark oval eyes one eye-width apart. "
    "Subtle expressions, relaxed shoulders. If shown, faded straight carpenter jeans with a loop "
    "on his left thigh and white low-top sneakers."
)
PIP = (
    "Pip is a 5 kg, 18-month-old male house cat drawn in simple manga shapes. Compact young adult, "
    "round haunches, head resting close to the bib and short visible forelegs when seated. "
    "A white blaze opens between the eyes into the white "
    "muzzle and pointed chest ruff. Triangular ears, two angular cheek tufts, tiny triangular nose, "
    "two short cheek marks per side, oval ink eyes with a single white pixel when open, "
    "short curved strokes when closed. Even silver screentone "
    "on cap and back, white paws, solid charcoal plume tail with a two-tuft tip. Keep the coat "
    "monochrome. Suggest fur with a few pointed turns in the silhouette. No individual hairs."
)
FIGURES = {
    "none": "No people or animals anywhere, even in reflections or at the frame edges.",
    "anonymous": "Keep the human presence anonymous, a simple silhouette without portrait detail.",
    "character": "Draw the requested people with individual silhouettes and contemporary clothing. Omit the recurring pair.",
    "caliper": "One human subject, Caliper alone. No pets. " + CALIPER,
    "avatar": "One human subject, Caliper alone. No pets. " + CALIPER,
    "pip": "One cat, Pip alone. No people or human body parts. " + PIP,
    "both": "One young man and one small cat. Keep their relative scale and shared perspective. " + CALIPER + " " + PIP,
    "partial": "Pip beside Caliper’s white low-tops and straight denim hems. Crop the person at the legs. " + PIP,
}


def prompt(scene, side, size, figure="none", scene_type=None, images=(), pov=False, workstation=False):
    w, h = size
    if scene_type:
        scene = f"{SCENES[scene_type]} {scene.strip()}"
    framing = "Keep the focal group inside the crop. Leave a continuous quiet area of deep charcoal."
    if side != "auto":
        empty = "left" if side == "right" else "right"
        space = "half" if w / h >= 2.5 else "third"
        framing = f"Group the detail on the {side}. Keep the {empty} {space} almost entirely charcoal."
    wording = "uncaptioned" if workstation else "wordless"
    lettering = "Limit lettering to explicitly requested screen text." if workstation else "No lettering."
    parts = [
        f"Draw one {wording} scene in stylized two-dimensional pixel manga, {w} × {h}. {scene.strip()}",
        FIGURES[figure],
    ]
    if workstation and figure in ("both", "pip"):
        parts.append(
            "For scale only, Pip’s seated height from paws to ears is roughly the short edge of the "
            "27-inch panel at equal depth. Keep the requested pose and location. Check against nearby "
            "furniture, accounting for distance and foreshortening."
        )
    if pov:
        parts.append(
            "First-person snapshot from Caliper’s position. Frame only what his phone camera can see. "
            "Capture one detail he paused to notice. Keep the photographer behind the lens "
            "except for any explicitly described detail or reflection. No phone border, camera controls, "
            "timestamp, caption or social interface. Keep the same drawn manga style."
        )
        if size == SIZES["photo"]:
            parts.append("Where natural, keep the key action within the middle 70% of the picture height.")
    if images:
        roles = [f"Image {i} — {role}" for i, (_, role) in enumerate(images, 1)]
        parts.append("\n".join(roles))
        if len(images) > 1:
            parts.append("Keep one drawing style throughout, set by image 1.")
        if figure in ("caliper", "pip", "both", "partial"):
            parts.append("Repose the characters as requested. Show only visible features. "
                         "Keep the balance, support and overlap clear. "
                         "Draw a contact edge and small shadow wherever weight rests. Omit sheet backgrounds.")
    parts.extend([
        "Follow the specified place and time. Default to a quiet present-day city after dark. "
        f"{framing} One main light picks out a single cluster. Lose shadow edges in charcoal.",
        "Respect gravity, perspective and occlusion. Clip any exterior view to its opening. "
        "One fine square grid throughout. Contours turn in single-cell steps. Use only charcoal #0F0E13, "
        "silver #A0A0A0 and white #FFFFFF. Large clean flat ink shapes, economical interior marks. "
        "Show half-tones as deliberate ordered checks on the page, thinning to isolated squares in shadow. "
        "Leave the white and charcoal planes clear. No photorealism, three-dimensional rendering, "
        f"airbrushed shading, random grain, gradients, borders or watermark. {lettering}",
    ])
    return "\n\n".join(parts)


def shot(args, size):
    images = studio.references(args.studio, args.style, args.caliper, args.pip, args.workstation)
    if args.style in ("shoes", "riverwalk"):
        figure = "partial"
    elif args.caliper and args.pip:
        figure = "both"
    elif args.caliper:
        figure = "caliper"
    elif args.pip:
        figure = "pip"
    else:
        figure = args.figure
    return {
        "referenced_image_paths": [str(path) for path, _ in images],
        "prompt": prompt(args.scene, args.side, size, figure, args.scene_type, images,
                         pov=args.pov, workstation=bool(args.workstation)),
    }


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
    y = {"top": 0.0, "center": 0.5, "bottom": 1.0}[args.vertical_anchor]
    method = Image.Resampling.NEAREST if args.nearest else Image.Resampling.BOX
    # Crop at the final aspect ratio, not the rounded grid's aspect ratio.
    crop = ImageOps.fit(gray, size, method=method, centering=(x, y))
    field = Image.new("L", (grid[0] * p, grid[1] * p), 0)
    field.paste(crop)
    cells = field.resize(grid, method)

    if args.palette_only:
        # Preserve existing screentone by snapping to the nearest ink without adding dots.
        indices = cells.point([0] * 88 + [1] * 120 + [2] * 48).tobytes()
    else:
        indices = screen(cells)
    dots = Image.frombytes("P", grid, indices)
    dots.putpalette([channel for rgb in INKS for channel in rgb])
    final = dots.resize(field.size, Image.Resampling.NEAREST).crop((0, 0, w, h))
    buf = BytesIO()
    final.save(buf, format="PNG", bits=2, optimize=True)
    data = buf.getvalue()
    if size in (SIZES["card"], SIZES["banner"]) and len(data) >= 300_000:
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
    if dark < 0.65 or dark > 0.98 or (w > h and quiet < 0.95):
        print("Review composition: check for busy margins or a lost subject.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    brief = commands.add_parser("prompt", help="print a standalone text prompt")
    brief.add_argument("--figure", choices=FIGURES, default="none")
    plan = commands.add_parser("shot", help="print an image brief with ordered local reference paths")
    plan.add_argument("--studio", type=Path, default=Path.home() / "Developer" / "caliper_studio")
    plan.add_argument("--style", choices=["auto", *sorted(studio.PLATES)], default="auto",
                      help="drawing reference, chosen by cast if omitted")
    plan.add_argument("--workstation", choices=studio.WORKSTATION,
                      help="27-inch monitor and light bar, or full desk including the Keychron K8 and mouse")
    plan.add_argument("--caliper", type=int, nargs="+", default=[], metavar="ID",
                      help="one Caliper view, e.g. 008, and optionally a detail view")
    plan.add_argument("--pip", choices=[*studio.PIP_VIEWS, *studio.PIP_POSES], nargs="+", default=[],
                      help="one Pip view and optionally an expression")
    plan.add_argument("--figure", choices=("none", "anonymous", "character"), default="none",
                      help="for shots of other residents without Caliper or Pip")
    for command in (brief, plan):
        command.add_argument("--pov", action="store_true", help="a phone snapshot from Caliper’s viewpoint")
        command.add_argument("--scene", default="", help="the visible action, camera and light")
        command.add_argument("--scene-type", choices=SCENES, help="canonical site scene")
        command.add_argument("--side", choices=("left", "right", "auto"))
    render = commands.add_parser("finish", help="crop and dither a raw illustration")
    render.add_argument("source", type=Path)
    render.add_argument("-o", "--output", type=Path, required=True)
    render.add_argument("--anchor", choices=("left", "center", "right"), default="center",
                        help="which edge to retain when cropping wide artwork")
    render.add_argument("--vertical-anchor", choices=("top", "center", "bottom"), default="center",
                        help="which edge to retain when cropping a taller photo for a share card")
    render.add_argument("--pixel", type=int, choices=range(1, 9), default=2)
    render.add_argument("--nearest", action="store_true", help="sample aligned pixel art without averaging")
    render.add_argument("--palette-only", action="store_true",
                        help="snap existing screentone to the three inks without adding dots")
    for command in (brief, plan, render):
        shape = command.add_mutually_exclusive_group()
        shape.add_argument("--format", choices=SIZES)
        shape.add_argument("--size", type=dimensions, help="custom WIDTHxHEIGHT")
    args = parser.parse_args()
    default_format = "card"
    if args.command != "finish":
        if not (args.scene.strip() or args.scene_type):
            parser.error("describe the shot in --scene or pick --scene-type")
        if args.pov:
            default_format = "photo"
        if args.side is None:
            args.side = "right" if args.command == "prompt" and not args.pov else "auto"
    size = args.size or SIZES[args.format or default_format]
    try:
        if args.command == "shot":
            if args.figure != "none" and (args.caliper or args.pip):
                parser.error("use --figure for residents or --caliper and --pip for the recurring characters")
            print(json.dumps(shot(args, size), ensure_ascii=False, indent=2))
        elif args.command == "prompt":
            print(prompt(args.scene, args.side, size, args.figure, args.scene_type, pov=args.pov))
        else:
            finish(args, size)
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
