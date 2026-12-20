"""Compose a Caliper illustration brief or finish an image model's raster locally."""

import argparse
import json
import math
from io import BytesIO
from pathlib import Path

import studio


SIZES = {"card": (1200, 630), "banner": (1500, 500), "photo": (1200, 900)}
WARP_DEFAULTS = {"wide": 96.0, "fisheye-full": 138.0, "fisheye": 152.0}
INKS = ((15, 14, 19), (160, 160, 160), (255, 255, 255))
MAT_COLOR = (210, 210, 210)  # --plate (#d2d2d2) mat border for share cards
CARD_MAT = (16, 16, 16, 16)  # left, top, right, bottom (1168x598 inner art -> 1200x630)
CARD_MAT_RADIUS = 16         # concentric pixel-stepped inner corner radius (matches X card corners)
BAYER = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))

# iPhone 18 Pro (48MP Pro Fusion) optical and optical-quality focal lengths for --pov shots.
# Each entry translates real lens geometry into 2D three-ink manga framing without photographic blur.
LENSES = {
    "13mm": (
        "Shot on an iPhone 18 Pro 13mm Ultra Wide lens (0.5x, 120° field of view). "
        "Use expansive wide-angle perspective with steep converging lines, strong foreground scale "
        "near the frame edges, and crisp graphic detail from near foreground to background."
    ),
    "24mm": (
        "Shot on an iPhone 18 Pro 24mm Main lens (1x). "
        "Use natural everyday smartphone wide-angle perspective with balanced room or street context, "
        "moderate depth recession, and clean crisp shapes across the frame."
    ),
    "28mm": (
        "Shot on an iPhone 18 Pro 28mm Main lens crop (1.2x). "
        "Use classic wide-normal street framing with gentle perspective and tidy verticals, "
        "keeping the subject grounded in its surroundings."
    ),
    "35mm": (
        "Shot on an iPhone 18 Pro 35mm Main lens crop (1.5x). "
        "Use natural documentary framing with minimal perspective distortion and a clear, "
        "unhurried separation between foreground subject and background."
    ),
    "48mm": (
        "Shot on an iPhone 18 Pro 48mm 2x Telephoto crop (2x). "
        "Use a normal-focal-length field of view with flat, undistorted verticals and tighter framing "
        "that isolates the subject without wide-angle stretch; simplify distant shapes into quieter ink."
    ),
    "100mm": (
        "Shot on an iPhone 18 Pro 100mm Fusion Telephoto lens (4x). "
        "Use telephoto perspective compression that stacks foreground and background planes closer "
        "together with near-parallel verticals and tight framing; let distant planes simplify into sparse dots or charcoal."
    ),
    "200mm": (
        "Shot on an iPhone 18 Pro 200mm 8x Telephoto crop (8x). "
        "Use strong long-telephoto compression that flattens distant architectural or street layers "
        "into tight, stacked graphic planes with minimal perspective convergence."
    ),
    "macro": (
        "Shot on an iPhone 18 Pro 13mm Ultra Wide in Macro mode, inches from the subject. "
        "Fill the frame with the close small detail at exaggerated near scale while the immediate "
        "background falls quickly into sparse screentone and deep charcoal."
    ),
}
LENS_ALIASES = {
    "0.5x": "13mm",
    "1x": "24mm",
    "1.2x": "28mm",
    "1.5x": "35mm",
    "2x": "48mm",
    "4x": "100mm",
    "8x": "200mm",
}
DEFAULT_LENS = "24mm"


# Fixed scenes in the recurring Caliper city. `--scene-type` picks one; if used,
# `--scene` supplies the extra, visible detail that makes this card specific.
SCENES = {
    "bridge": "A pedestrian bridge with a concrete parapet and a repeating baluster-and-rail railing recedes in one-point perspective toward a dense city skyline of towers under a single full moon. A large rounded arch behind the walkway frames the skyline and the moon. Moonlight catches the deck and the distant towers fall back into charcoal.",
    "dead-end": "A narrow, quiet street ends at a blank brick wall with a chain-link fence, no opening and no way forward. A single dim lamp high on the wall throws one pool of light onto the concrete. The rest of the alley recedes into charcoal. A dead end, nothing ahead.",
}


def lens_choice(value):
    key = value.strip().lower()
    key = LENS_ALIASES.get(key, key)
    if key not in LENSES:
        choices = ", ".join(LENSES)
        aliases = ", ".join(LENS_ALIASES)
        raise argparse.ArgumentTypeError(f"choose a lens ({choices}) or zoom ({aliases})")
    return key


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
    "street": "Omit Caliper and Pip. Include only the people, animals or objects explicitly described in the scene.",
    "anonymous": "Keep the human presence anonymous, a simple silhouette without portrait detail.",
    "character": "Draw the requested people with individual silhouettes and contemporary clothing. Omit the recurring pair.",
    "caliper": "One human subject, Caliper alone. No pets. " + CALIPER,
    "avatar": "One human subject, Caliper alone. No pets. " + CALIPER,
    "pip": "One cat, Pip alone. No people or human body parts. " + PIP,
    "both": "One young man and one small cat. Keep their relative scale and shared perspective. " + CALIPER + " " + PIP,
    "partial": "Pip beside Caliper’s white low-tops and straight denim hems. Crop the person at the legs. " + PIP,
}


def prompt(scene, side, size, figure="street", scene_type=None, images=(), pov=False, workstation=False, lens=None):
    w, h = size
    if scene_type:
        scene = f"{SCENES[scene_type]} {scene.strip()}"
    framing = (
        "Frame naturally like a candid street photograph; let shadows fall where the light drops off "
        "rather than forcing an empty charcoal margin."
    )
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
        active_lens = lens or DEFAULT_LENS
        parts.append(
            "First-person snapshot from Caliper’s position. Frame only what his phone camera can see. "
            f"{LENSES[active_lens]} "
            "Capture one detail he paused to notice. Keep the photographer behind the lens "
            "except for any explicitly described detail or reflection. No phone border, camera controls, "
            "timestamp, caption or social interface. Translate optical framing and depth into crisp "
            "drawn manga geometry—allow crisp manga speed lines or horizontal motion streaks clipped "
            "to moving trains or windows, but never photographic bokeh blur, lens flare or chromatic aberration."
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
                         pov=args.pov, workstation=bool(args.workstation), lens=args.lens),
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


def warp_lens(gray, mode, fov=None):
    """Apply an equidistant outward-barrel lens warp before Bayer dithering."""
    from PIL import Image

    deg = WARP_DEFAULTS[mode] if fov is None else float(fov)
    if not (30.0 <= deg <= 175.0):
        raise ValueError("--fov must be between 30 and 175 degrees")
    w, h = gray.size
    cx, cy = (w - 1) / 2.0, (h - 1) / 2.0
    hx, hy = w / 2.0, h / 2.0
    theta_max = math.radians(deg / 2.0)
    tan_max = math.tan(theta_max)
    circular = mode == "fisheye"
    if circular:
        r_ref = 0.96 * min(hx, hy)
        src_r_ref = min(hx, hy)
    else:
        r_ref = math.hypot(hx, hy)
        src_r_ref = r_ref
    f_out = r_ref / theta_max
    f_in = src_r_ref / tan_max

    try:
        import numpy as np
    except ImportError:
        src = gray.load()
        out = bytearray(w * h)
        for y in range(h):
            dy = y - cy
            row = y * w
            for x in range(w):
                dx = x - cx
                rd = math.hypot(dx, dy)
                if circular and rd > r_ref:
                    continue
                if rd > 1e-6:
                    scale = (f_in * math.tan(min(rd / f_out, 1.50))) / rd
                else:
                    scale = f_in / f_out
                u = cx + dx * scale
                v = cy + dy * scale
                if 0.0 <= u <= w - 1 and 0.0 <= v <= h - 1:
                    u0, v0 = int(u), int(v)
                    u1, v1 = min(u0 + 1, w - 1), min(v0 + 1, h - 1)
                    du, dv = u - u0, v - v0
                    val = (
                        src[u0, v0] * (1 - du) * (1 - dv)
                        + src[u1, v0] * du * (1 - dv)
                        + src[u0, v1] * (1 - du) * dv
                        + src[u1, v1] * du * dv
                    )
                    out[row + x] = max(0, min(255, round(val)))
        return Image.frombytes("L", (w, h), bytes(out))

    arr = np.asarray(gray, dtype=np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx = xx - cx
    dy = yy - cy
    rd = np.sqrt(dx * dx + dy * dy)
    theta = np.minimum(rd / f_out, 1.50)
    scale = np.where(rd > 1e-6, (f_in * np.tan(theta)) / np.maximum(rd, 1e-6), f_in / f_out)
    u = cx + dx * scale
    v = cy + dy * scale
    valid = (u >= 0) & (u <= w - 1) & (v >= 0) & (v <= h - 1)
    if circular:
        valid &= rd <= r_ref
    u0 = np.clip(np.floor(u).astype(np.int32), 0, w - 1)
    v0 = np.clip(np.floor(v).astype(np.int32), 0, h - 1)
    u1 = np.clip(u0 + 1, 0, w - 1)
    v1 = np.clip(v0 + 1, 0, h - 1)
    du = u - u0
    dv = v - v0
    sampled = (
        arr[v0, u0] * (1 - du) * (1 - dv)
        + arr[v0, u1] * du * (1 - dv)
        + arr[v1, u0] * (1 - du) * dv
        + arr[v1, u1] * du * dv
    )
    warped = np.where(valid, sampled, 0.0)
    return Image.fromarray(np.clip(np.round(warped), 0, 255).astype(np.uint8))


def finish(args, size):
    try:
        from PIL import Image, ImageDraw, ImageOps
    except ImportError:
        raise SystemExit("Finishing requires Python with Pillow. Prompt mode does not.") from None

    if args.output.suffix.lower() != ".png":
        raise ValueError("choose a .png destination")
    w, h = size
    use_mat = (size == SIZES["card"]) and not getattr(args, "no_mat", False)
    if use_mat:
        ml, mt, mr, mb = CARD_MAT
        art_w, art_h = w - ml - mr, h - mt - mb
    else:
        ml = mt = 0
        art_w, art_h = w, h
    p = args.pixel
    # Whole square cells, clipping only the last partial row/column at the edge.
    grid = ((art_w + p - 1) // p, (art_h + p - 1) // p)
    with Image.open(args.source) as src:
        rgba = ImageOps.exif_transpose(src).convert("RGBA")
    gray = Image.new("L", rgba.size, 0)
    gray.paste(rgba.convert("L"), mask=rgba.getchannel("A"))
    x = {"left": 0.0, "center": 0.5, "right": 1.0}[args.anchor]
    y = {"top": 0.0, "center": 0.5, "bottom": 1.0}[args.vertical_anchor]
    method = Image.Resampling.NEAREST if args.nearest else Image.Resampling.BOX
    # Crop at the final aspect ratio, not the rounded grid's aspect ratio.
    crop = ImageOps.fit(gray, (art_w, art_h), method=method, centering=(x, y))
    if args.warp:
        crop = warp_lens(crop, args.warp, args.fov)
    field = Image.new("L", (grid[0] * p, grid[1] * p), 0)
    field.paste(crop)
    cells = field.resize(grid, method)

    if args.palette_only:
        # Preserve existing screentone by snapping to the nearest ink without adding dots.
        indices = cells.point([0] * 88 + [1] * 120 + [2] * 48).tobytes()
    else:
        indices = screen(cells)
    dots = Image.frombytes("P", grid, indices)
    palette = (*INKS, MAT_COLOR) if use_mat else INKS
    dots.putpalette([channel for rgb in palette for channel in rgb])
    art = dots.resize(field.size, Image.Resampling.NEAREST).crop((0, 0, art_w, art_h))
    if use_mat:
        r_cells = max(1, round(CARD_MAT_RADIUS / p))
        mask_grid = Image.new("1", grid, 0)
        ImageDraw.Draw(mask_grid).rounded_rectangle(
            [0, 0, grid[0] - 1, grid[1] - 1], radius=r_cells, fill=1
        )
        mask = mask_grid.resize(field.size, Image.Resampling.NEAREST).crop((0, 0, art_w, art_h))
        final = Image.new("P", (w, h), 3)
        final.putpalette([channel for rgb in palette for channel in rgb])
        final.paste(art, (ml, mt), mask)
    else:
        final = art
    buf = BytesIO()
    final.save(buf, format="PNG", bits=2, optimize=True)
    data = buf.getvalue()
    if size in (SIZES["card"], SIZES["banner"]) and len(data) >= 300_000:
        raise ValueError("over 300 KB: try a larger --pixel setting")
    with Image.open(BytesIO(data)) as check:
        expected = set(palette)
        colors = {rgb: count for count, rgb in check.convert("RGB").getcolors(len(expected)) or []}
        if check.size != size or colors.keys() != expected:
            raise ValueError("expected charcoal, silver and white: check source tones and crop")
        dark = colors[INKS[0]] / (art_w * art_h)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("xb") as out:
        out.write(data)
    mat_note = ", 16px curved mat" if use_mat else ""
    print(f"{args.output}: {w}x{h}, {len(data):,} bytes, {dark:.1%} charcoal{mat_note}")
    if dark < 0.25 or dark > 0.98:
        print("Review composition: extreme ink balance.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    brief = commands.add_parser("prompt", help="print a standalone text prompt")
    brief.add_argument("--figure", choices=FIGURES, default="street")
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
    plan.add_argument("--figure", choices=("street", "none", "anonymous", "character"), default="street",
                      help="street (default: keep explicitly described subjects), none (strictly uninhabited), "
                           "anonymous (silhouette passerby), or character (distinct residents)")
    for command in (brief, plan):
        command.add_argument("--pov", action="store_true", help="a phone snapshot from Caliper’s viewpoint")
        command.add_argument("--lens", type=lens_choice,
                             help="iPhone 18 Pro lens for --pov shots: 13mm (0.5x), 24mm (1x, default), "
                                  "28mm (1.2x), 35mm (1.5x), 48mm (2x), 100mm (4x), 200mm (8x), or macro")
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
    render.add_argument("--warp", choices=tuple(WARP_DEFAULTS),
                        help="apply an outward-barrel optical warp before dithering: "
                             "wide (96° subtle wide-angle), fisheye-full (138° diagonal), or fisheye (152° circular)")
    render.add_argument("--fov", type=float,
                        help="override diagonal/diameter FOV in degrees for --warp (30-175)")
    render.add_argument("--no-mat", action="store_true",
                        help="omit the default 16px --plate (#d2d2d2) curved mat border on 1200x630 share cards")
    for command in (brief, plan, render):
        shape = command.add_mutually_exclusive_group()
        shape.add_argument("--format", choices=SIZES)
        shape.add_argument("--size", type=dimensions, help="custom WIDTHxHEIGHT")
    args = parser.parse_args()
    default_format = "card"
    if args.command != "finish":
        if not (args.scene.strip() or args.scene_type):
            parser.error("describe the shot in --scene or pick --scene-type")
        if args.lens and not args.pov:
            parser.error("--lens requires --pov")
        if args.pov:
            default_format = "photo"
        if args.side is None:
            args.side = "auto"
    elif args.fov is not None and not args.warp:
        parser.error("--fov requires --warp")
    size = args.size or SIZES[args.format or default_format]
    try:
        if args.command == "shot":
            if args.figure != "street" and (args.caliper or args.pip):
                parser.error("use --figure for residents/empty scenes or --caliper and --pip for the recurring characters")
            print(json.dumps(shot(args, size), ensure_ascii=False, indent=2))
        elif args.command == "prompt":
            print(prompt(args.scene, args.side, size, args.figure, args.scene_type,
                         pov=args.pov, lens=args.lens))
        else:
            finish(args, size)
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
