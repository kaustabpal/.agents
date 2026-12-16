"""Select original Caliper Studio drawings and extract individual views from Pip's guide."""

import subprocess
import tempfile
from pathlib import Path


# A plate can only be used when all the characters visible in it are wanted.
WORLD = {
    "river": "world/02-River-crossing.png",
    "balcony": "world/03-Balcony.png",
    "shelter": "world/04-Bus-shelter.png",
    "desk": "world/05-Notebook.png",
    "canopy": "style_references/cubbon-canopy.png",
}
WORKSTATION = {
    "monitor": "style_references/workstation-monitor.png",
    "full": "style_references/workstation-full.png",
}
CALIPER = {
    "portrait": "style_references/caliper-portrait.png",
    "train": "caliper/references/07-Train-window.png",
    "stairs": "caliper/references/caliper_v03_first_steps.png",
}
PIP = {
    "curl": "style_references/pip-on-bag.png",
    "rest": "pip_cat/references/06-Pip-at-rest.png",
    "bag": None,
}
PAIR = {
    "after-hours": "style_references/after-hours.png",
    "study": "style_references/study-scale.png",
    "meeting": "style_references/shared-look.png",
    "shoes": "style_references/pip-on-shoes.png",
    "rooftop": "pip_cat/references/01-Rooftop.png",
    "gaze": None,
    "riverwalk": None,
}
PLATES = {**WORLD, **CALIPER, **PIP, **PAIR}

# The lighting example is deliberately excluded from image inputs. The
# character sheets and supplied manga artwork define the rendering.
STYLE_NOTES = {
    "canopy": "Group nearby leaves and branches into connected charcoal silhouettes. "
              "Use ordered silver dots in the middle distance and pale crowns around an opening. "
              "Let small gaps carry light through the leaves. Adapt to the requested time of day. "
              "Leave out the bench and curved path unless they belong in the scene.",
    "after-hours": "Match the wide spacing, crisp stepped contours and small white faces. "
                   "Use the same density of ordered dots in shadows and reflections.",
    "study": "Use the full seated figure, floor plane and desk for scale. Draw exactly one man and one cat. "
             "Omit the avatar, typography and branding. Use the requested cat pose and equipment.",
    "portrait": "Match the jagged hair mass, flat white face, small silver shadow planes and simple frames.",
    "curl": "Match the compact silhouette, white tufts, printed dot fields and clean flat facial shapes.",
    "meeting": "Match the simple white faces, relative head sizes, quiet gaze and screened clothing.",
    "shoes": "Match the overhead perspective, compact cat proportions and separation of overlapping forms. "
             "Use only the parts of the human specified in the scene.",
}


# Embedded image number, native dimensions, then pixel bounds (left, top, right, bottom).
# These are whole drawings from the PDF, including the tips of ears and tails.
PIP_SHEETS = {
    7: ((3258, 1086), {
        "front": (0, 159, 540, 930),
        "quarter": (564, 159, 1224, 930),
        "profile": (1230, 159, 2037, 930),
        "rear-quarter": (2043, 159, 2709, 930),
        "back": (2715, 159, 3258, 930),
    }),
    1: ((2048, 1368), {
        "neutral": (40, 72, 636, 664),
        "tilt": (720, 32, 1352, 648),
        "listening": (1404, 68, 2036, 664),
        "focus": (40, 728, 668, 1344),
        "blink": (708, 744, 1340, 1344),
        "chirp": (1376, 708, 2036, 1332),
    }),
    12: ((2048, 1368), {
        "stride": (108, 0, 1036, 648),
        "look-back": (1100, 0, 1980, 672),
        "waiting": (140, 648, 824, 1368),
        "asleep": (1104, 868, 1852, 1368),
    }),
}
PIP_VIEWS = {view: number for number, (_, views) in PIP_SHEETS.items() for view in views}
# Individual crops of the two supplemental pose sheets. They do not require PDF extraction.
PIP_POSES = ("sit-front", "sit-angled", "paws-forward", "step", "stretch", "curled")
# The guide carries the clean three-ink artwork for these scenes. Loose copies
# of Shared Gaze and Riverwalk use different crops and intermediate colours.
PIP_SCENES = {"gaze": (0, (1776, 888)), "bag": (16, (1776, 888)), "riverwalk": (21, (1080, 1920))}


def pip_drawings(folder, style, views):
    """Select single poses from disk and extract any remaining views from the PDF."""
    result = {}
    guide_views = []
    for view in views:
        if view in PIP_POSES:
            path = folder / "pip-poses" / f"pip-{view}.png"
            if not path.is_file():
                raise ValueError(f"Missing Pip pose at {path}. Check the --studio directory.")
            result[view] = path
        else:
            guide_views.append(view)
    if not guide_views and style not in PIP_SCENES:
        return result

    try:
        from PIL import Image
    except ImportError:
        raise ValueError("Pip guide extraction needs Python with Pillow") from None

    pdf = folder / "Pip-Pixel-Guide.pdf"
    if not pdf.is_file():
        raise ValueError(f"Missing Pip guide at {pdf}")
    wanted = {}
    if style in PIP_SCENES:
        number, size = PIP_SCENES[style]
        wanted[style] = (number, size, None)
    for view in guide_views:
        number = PIP_VIEWS[view]
        size, bounds = PIP_SHEETS[number]
        wanted[view] = (number, size, bounds[view])

    with tempfile.TemporaryDirectory() as scratch:
        prefix = Path(scratch) / "page"
        try:
            subprocess.run(["pdfimages", "-png", str(pdf), str(prefix)], check=True)
        except FileNotFoundError:
            raise ValueError("Pip guide extraction needs Poppler's pdfimages") from None
        except subprocess.CalledProcessError:
            raise ValueError(f"Could not extract the artwork from {pdf}") from None

        output = Path(tempfile.mkdtemp(prefix="caliper-refs-"))
        for name, (number, size, bounds) in wanted.items():
            source = Path(f"{prefix}-{number:03d}.png")
            if not source.is_file():
                raise ValueError(f"Check the layout of {pdf} for {name}")
            with Image.open(source) as sheet:
                if sheet.size != size:
                    raise ValueError(f"Pip guide layout changed for {name}. Inspect the new sheet.")
                result[name] = output / f"pip-{name}.png"
                drawing = sheet.crop(bounds) if bounds else sheet
                drawing.save(result[name])
        return result


def workstation_reference(root, view):
    """Use the desk drawings for the equipment. The screen belongs to the new scene."""
    path = root / WORKSTATION[view]
    if not path.is_file():
        raise ValueError(f"Missing workstation reference at {path}. Check the --studio directory.")
    role = (
        "Caliper’s workstation. Match the single 27-inch landscape monitor, slim dark bezel, centred stem, "
        "low broad base and long light bar clipped to the top centre with a white underside. "
    )
    if view == "full":
        role += (
            "The dark Keychron K8 sits slightly left of centre. Keep the tenkeyless layout, "
            "function row, six-key navigation block, inverted-T arrows and no number pad. "
            "The rounded dark mouse with a scroll wheel sits immediately "
            "to the keyboard’s right as seen from the chair. "
        )
    role += (
        "Turn the screen toward the user at the chair. Show only equipment visible from the requested angle. Ignore incidental props and replace "
        "the sample document entirely. Follow the scene for screen content. Use abstract marks "
        "unless specific text is requested. Never inherit names or contact details from this reference."
    )
    return path, role


def references(root, style, caliper, pip, workstation=None):
    """Return ordered pairs of absolute image paths and their roles."""
    root = root.expanduser().resolve()
    hardware = workstation_reference(root, workstation) if workstation else None
    if style == "auto":
        if hardware and not (caliper or pip):
            return [hardware]
        if caliper and pip:
            style = "after-hours"
        elif caliper:
            style = "portrait" if caliper[0] in range(1, 7) else "train"
        else:
            style = "curl" if pip else "shelter"
    if style in PAIR and not (caliper and pip):
        raise ValueError(f"{style} shows both characters. Supply --caliper and --pip or use a world plate.")
    if style in CALIPER and not caliper:
        raise ValueError(f"{style} shows Caliper. Supply --caliper or use a world plate.")
    if style in PIP and not pip:
        raise ValueError(f"{style} shows Pip. Supply --pip or use a world plate.")
    if style in ("shoes", "riverwalk") and len(caliper) > 1:
        raise ValueError("Use one full-length Caliper view for the shoes and denim.")
    if len(caliper) > 2 or len(pip) > 2:
        raise ValueError("Use one view per character and an optional second detail view.")

    human = root / "caliper" / "references"
    cat = root / "pip_cat" / "references"
    caliper_paths = []
    for number in caliper:
        matches = sorted(human.glob(f"caliper_{number:03d}_*.png"))
        if len(matches) != 1:
            raise ValueError(f"Expected one Caliper view {number:03d} under {human}")
        caliper_paths.append(matches[0])

    drawings = pip_drawings(cat, style, pip) if pip else {}
    source = PLATES[style]
    plate = root / source if source else drawings[style]
    if not plate.is_file():
        raise ValueError(f"Missing scene at {plate}. Check the --studio directory.")

    direction = STYLE_NOTES.get(style, "Match the pixel size, line weight, light and spacing.")
    images = [(plate, f"Drawing style. {direction} Recompose for the described scene. Omit incidental props.")]
    if style in ("shoes", "riverwalk"):
        images.append((caliper_paths[0], "Only the sneaker and denim hems. Keep the face and torso out of frame."))
    elif caliper_paths:
        images.append((caliper_paths[0], "Caliper’s identity and proportions only. "
                       "Match the hair and frames. Follow the requested pose and outfit."))
        if len(caliper_paths) == 2:
            images.append((caliper_paths[1], "Caliper’s facial detail only. Match his hairline, eyes, jaw and frames."))
    if pip:
        images.append((drawings[pip[0]], "Pip’s identity and markings only. Match the head shape, blaze, "
                       "body proportions and plume silhouette wherever visible."))
        if len(pip) == 2:
            images.append((drawings[pip[1]], "Pip’s expression only. Match the ear angles, eyes and muzzle."))
    if hardware:
        images.append(hardware)
    return images
