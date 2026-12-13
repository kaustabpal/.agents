# The Caliper world

One world, one setting, one palette. Every Caliper Dynamics picture — share card, banner, cover, the 404 card, and the logo — is cut from the same cloth. The setting is always **the same nocturnal city**, and every scene is a place inside it. There is no second world, no fantasy land, no retro future.

This file is the canonical reference. `SKILL.md` and the field guide point to it. When in doubt, come back here.

## The world

A quiet, near-future city at night, drawn in stark monochrome. It looks like an urban night scene engraved as a dot-screen halftone: real architecture, hard edges, empty black. The home card is the establishing shot. Everything is present-day; nothing is retro or science-fictional. Do not add gadgets just to signal modernity.

**Recurring landmarks** (the signature devices):

- The **arched walkway / bridge** with a repeating baluster-and-rail railing, leading the eye into the city. This is the "you are about to enter the world" shot.
- A single **full moon** high in the sky — the implied light source.
- A dense **city skyline** of towers and high-rises, silhouetted, falling back into darkness.
- Deep **one-point perspective**: railings and deck recede to a vanishing point, converging line work and decreasing detail.

A scene is built from these devices remixed, not repeated verbatim. The bridge is the entry; an alley, a factory, a platform, a rooftop are other places in the same city. Each must still read as *this* world.

## Palette (locked, pixel-verified)

Exactly four ink values. Do not introduce a fifth.

| Ink | RGB | Use |
| --- | --- | --- |
| Deep charcoal (background) | `(15, 14, 18)` | The canvas / void. The scene's black. |
| Black | `(0, 0, 0)` | Portrait only — hair and glasses. Never pure black in a scene. |
| Silver grey | `(160, 160, 160)` | The mid-tone. |
| White | `(255, 255, 255)` | The highlight. |

**Grey is achieved two different ways — match the shot type:**

- **Wide scenes** (share cards, banners, the city): grey is **ordered Bayer / checkerboard screentone** dither. Silver and white (and grey and charcoal) alternate in 2×2/3×3 clusters. There is no flat grey field — every grey field is a stippled halftone that reads silver at a distance.
- **Tight portraits** (the mascot): grey is **flat**, solid uniform blocks. No dithering.

## Light

One implied cool light source: the moon (or a single lamp), up and slightly off-centre. Bright planes are carved out through the dither, not painted — the lit deck and rail tops are silver-white stipple that gets denser toward the light and sparser into charcoal as it recedes. The moon is a solid white disc. Contrast is extreme: near-black to pure white with one mid-tone between. No smooth gradients, no glow, no airbrush.

## Composition

- Push the subject **off-centre**. Leave a large field of deep charcoal (an empty third, or half of a wide banner).
- **Never centre a logo lockup or a badge.**
- Favour **a sweep of interest against negative space** — a diagonal or horizontal band, not a filled frame.
- Use framing-within-the-frame (the arch as a vignette) and leading lines (railings to a vanishing point).
- The thumbnail must read as **one pool of light in a large dark space**.

## The mascot

A young person with **short, tousled, serrated black hair**, **thick rectangular glasses**, a calm, wry, quietly attentive expression, cut off at the bottom edge (bust). Face is white with one flat silver plane on the lit side. The hair is a pure black mass whose silhouette carries the character — no interior modelling.

The mascot is the **logo only**. It does not appear in share cards by default. Cards are places in the world.

## People and characters

- A card is **uninhabited by default** — a quiet place in the city. Do not add a person unless the idea needs one.
- When the idea needs a person, you may place **a distinct character** in the world — not necessarily Caliper. Give every character their own appearance, wardrobe and posture; no signature outfit, no recurring prop. They are drawn on the same fine pixel grid and in the same light as the scene. Use a silhouette (`--figure anonymous`), a distinct person (`--figure character`), or the author's avatar (`--figure avatar`) only when the author's identity is indispensable.
- **Caliper (the mascot) appears only when the idea is specifically about Caliper** — the learner, the writer, the person at the machine. Use `--figure avatar` for that. Otherwise other characters carry the scene, or no one does.

## No recurring props

Calipers, gauges, desks, mugs, cats, generic "AI" iconography, skulls, drips, glitch type, scanlines, and flat gray panels are all forbidden. If a prop appears, it belongs to the scene, not to the brand. The recurring identity comes from the palette, the light, the empty black, and the landmarks — not from a logo prop repeated across cards.

## Acceptance test

At thumbnail: one luminous cluster in uninterrupted darkness. At full size: delicate stepped contours, distinct silver halftone patches, crisp white highlights. Reject a generic dithered photo, a two-tone stencil, a smooth gradient, a chunky sprite, or a flat gray field — even if the palette is correct.
