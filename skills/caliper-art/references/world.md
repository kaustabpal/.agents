# The Caliper world

One world, one setting, one palette. Every Caliper Dynamics picture — share card, banner, cover, the 404 card, and the logo — is cut from the same cloth.

This file is canonical. It describes **how the world is**, not a list of the props that have appeared in it. The bridge, the moon and the skyline are *applications* of the rules below, not the rules themselves. Any new element is judged against these rules, so the world can grow and still stay one place. `SKILL.md` and the field guide point here.

## The world — how it is

A quiet, present-day city at night, drawn as a monochrome engraving. Not a fantasy, not a retro or sci-fi future. The materials are the ones a modern city already has — concrete, steel, glass, brick, asphalt, railings, windows — stripped to ink and set at night. The mood is stillness and distance: a vast dark place where one thing is lit and everything else recedes into black. The viewer should feel calm and alone with a single idea.

Everything is drawn on a fine square pixel grid, the way a manga illustrator works. Contours curve in tiny one-cell steps, usually one stroke thick. Lines break on the shadow side. Distant forms fade to faint dotted outlines. Nothing is painted as a smooth shape.

One cool light source implies all of it — a full moon or a lone tall lamp, up and slightly off-centre. Surfaces facing it are carved out as white and near-white shapes; everything on the far side of a form merges straight into the charcoal with no visible edge. Contrast is extreme: near-black to pure white, with one mid-tone between.

## The rules that govern what belongs

These define the world; apply them to any new element.

- **Era.** Present day. Make the era legible from the shapes and materials already in the scene. Nothing retro, nostalgic or science-fictional; no gadgets added just to signal modernity. If the word "modern" left the prompt, would the scene still look current?
- **Palette.** Three inks only (below). Grey is ordered halftone in wide scenes, flat in tight portraits. No fourth colour ever.
- **Light.** One small cool source, up and off-centre. Bright planes are carved out, not painted. The far side of every object merges into charcoal.
- **Depth.** One-point perspective. Kerbs, railings and edges converge to a vanishing point; detail thins with distance.
- **Composition.** Concentrate detail on one side; leave a third of a card (or half of a wide banner) as deep charcoal. Subjects sit off-centre. Logos and badges never sit centred.
- **Meaning.** One relationship per scene, answered as a place, not a diagram (see below).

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
- Use framing-within-the-frame and leading lines to pull the eye to the light.
- The thumbnail must read as **one pool of light in a large dark space**.

## The relationship a scene expresses

The world answers an idea with a place, not a diagram. Choose one relationship per scene and invent the place that carries it. Examples of the relationships the world is good at:

- A **threshold** the viewer is about to cross (the world is about to be entered).
- A **dead end** — a passage with no way forward (the reader must turn back).
- A **trace** — one object quietly holding the imprint of something larger.
- A **shape of the idea** — a place where one concept becomes physical.

The oddity can be physically impossible, but it must be deliberate, visible and specific. Do not label it or spell out the algorithm inside the image. If the scene could accompany any post, find a sharper relationship; if it takes a paragraph to explain, simplify.

## The belongs test

An element belongs here if **all** of these hold:

1. It is a real, present-day urban thing (a place inside the city, or an object that exists there).
2. It is lit by the one cool source and falls to charcoal away from the light.
3. It can be drawn on the fine grid in the three inks.
4. At thumbnail size, the whole image reads as one luminous cluster against uninterrupted darkness.

Reject an element if it needs a caption, or if it reads as retro, sci-fi, decorative, or digital — screen glow, scanlines, glitch type, flat grey panels, signage, crowds, garlands, or any texture that is not the halftone.

## People and characters

- A card is **uninhabited by default** — a quiet place in the city. Do not add a person unless the idea needs one.
- When the idea needs a person, you may place **a distinct character** in the world — not necessarily Caliper. Give every character their own appearance, wardrobe and posture; no signature outfit, no recurring prop. They are drawn on the same fine pixel grid and in the same light as the scene. Use a silhouette (`--figure anonymous`), a distinct person (`--figure character`), or the author's avatar (`--figure avatar`) only when the author's identity is indispensable.
- **Caliper (the mascot) appears only when the idea is specifically about Caliper — the young engineer, the person at the machine.** Use `--figure avatar` for that. Otherwise other characters carry the scene, or no one does.

## The mascot

A young engineer about **176 cm (5 ft 9 in)** with **short, tousled, serrated black hair**, **thick rectangular glasses**, a calm, wry, quietly attentive expression, and a lean, athletic build, cut off at the bottom edge (bust). Face is white with one flat silver plane on the lit side. The hair is a pure black mass whose silhouette carries the character — no interior modelling.

The mascot is the **logo only**. It does not appear in share cards by default. Cards are places in the world.

## Established applications (examples, not the definition)

These are the known uses of the rules, kept for continuity. New scenes follow the same rules and may be invented.

| Scene | When | What it shows |
| --- | --- | --- |
| Entry | Home / landing card | The world is about to be entered: a threshold under one light, leading into the dark city. |
| Dead end | 404 | A passage with no way forward: one dim light, a lot of empty black. |
| Post scene | Per-post card | A place in the world that embodies the post's idea. |

## Acceptance test

At thumbnail: one luminous cluster in uninterrupted darkness. At full size: delicate stepped contours, distinct silver halftone patches, crisp white highlights. Reject a generic dithered photo, a two-tone stencil, a smooth gradient, a chunky sprite, or a flat gray field — even if the palette is correct.
