"""Select three-ink scene plates and workstation drawings for the art helper."""

from pathlib import Path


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
PLATES = WORLD

STYLE_NOTES = {
    "canopy": "Group nearby leaves and branches into connected charcoal silhouettes. "
              "Use ordered silver dots in the middle distance and pale crowns around an opening. "
              "Let small gaps carry light through the leaves. Adapt to the requested time of day. "
              "Leave out the bench and curved path unless they belong in the scene.",
}


def workstation_reference(root, view):
    """Use the desk drawings for the equipment. The screen belongs to the new scene."""
    path = root / WORKSTATION[view]
    if not path.is_file():
        raise ValueError(f"Missing workstation reference at {path}. Check the --studio directory.")
    role = (
        "Workstation. Match the single 27-inch landscape monitor, slim dark bezel, centred stem, "
        "low broad base and long light bar clipped to the top centre with a white underside. "
    )
    if view == "full":
        role += (
            "The dark Keychron K8 sits slightly left of centre. Keep the tenkeyless layout, "
            "function row, six-key navigation block, inverted-T arrows and no number pad. "
            "The rounded dark mouse with a scroll wheel sits immediately "
            "to the keyboard’s right as seen from the seated position. "
        )
    role += (
        "Turn the screen toward the user at the chair. Show only equipment visible from the requested angle. Ignore incidental props and replace "
        "the sample document entirely. Follow the scene for screen content. Use abstract marks "
        "unless specific text is requested. Never inherit names or contact details from this reference."
    )
    return path, role


def references(root, style, workstation=None):
    """Return ordered pairs of absolute image paths and their roles."""
    root = root.expanduser().resolve()
    hardware = workstation_reference(root, workstation) if workstation else None
    if style == "auto":
        if hardware:
            return [hardware]
        style = "shelter"
    source = PLATES[style]
    plate = root / source
    if not plate.is_file():
        raise ValueError(f"Missing scene at {plate}. Check the --studio directory.")
    direction = STYLE_NOTES.get(style, "Match the pixel size, line weight, light and spacing.")
    images = [(plate, f"Drawing style. {direction} Recompose for the described scene. Omit incidental props.")]
    if hardware:
        images.append(hardware)
    return images
