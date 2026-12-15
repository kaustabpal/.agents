# Character continuity

Use the five user-supplied pictures under `style_references/` for the drawing style. Match each character to the closest *angle* first. Pose is a separate instruction. When someone looks away or is cropped, respect what is hidden. Use only the references the shot needs.

## Caliper

- **Face.** Study `caliper-portrait.png`. Black hair is one charcoal mass with short irregular steps at the crown and a distinct jagged fringe. The face tapers to a short chin. Keep an eye's width between the small ink eyes. A few flat silver pixels describe the nose, jaw or neck. The mouth is a short stepped stroke. The thick square frames have clear lenses. Keep rims matte, eyes legible, no shine, sparks, stars or flare on the glasses.
- **Gesture.** At 26 and 176 cm, Caliper is lean, seven heads tall, relaxed shoulders and a slight taper to the waist. Let his eyes lead a turn. A tiny change in one brow or the angle of the chin is often enough.
- **Clothing.** Use the requested outfit. The walk-home default is a charcoal hoodie, hood down, two loose white cords, ribbed cuffs. His other looks are a white crew, a washed dark pocket tee and an open grey overshirt over white with sleeves rolled below the elbows. For full-length views check the straight faded carpenter jeans, loop on **his left** thigh, single break at the hem and white low-tops. Keep cords exclusive to the hoodie.
- **Input.** Give `--caliper` one numbered view from `caliper/references/`. For a full pose with a legible face, a second number can specify the face angle. Prefer the original turnaround and expression drawings for identity. Later studies can inform the action. The white cat in `caliper_v02_sleeping_cat.png` differs from Pip. Exclude it.

| Purpose | View numbers |
| --- | --- |
| Face | 001 front, 002 three-quarter right, 003 left profile, 004 downward, 005 chin up, 006 glance |
| Full figure | 007 front, 008 three-quarter, 009 profile left, 010 back, 011 rear three-quarter |
| Outfit | 012 white crew, 013 pocket tee, 014 open overshirt |
| Action | 015 side light, 016 reading, 017 coffee, 018 over shoulder, 019 typing, 020 walking, 021 seated, 022 approaching, 023 folded arms |
| Other angles | 024 low angle, 025 right profile, 026 thinking, 027 half smile, 028 at rail, 029 writing |

## Pip

- **Shape.** The cap comes down each side of a white blaze that widens into the muzzle and pointed bib. Keep the white forelegs, compact paws and shaded saddle. Two sharp turns define each cheek. The plume tail is a broad solid charcoal curl with a split tip. Describe its lit edge sparingly. Use clean silhouettes to show the long coat. Reject naturalistic fur, sculpted muscles, rows of whiskers or fabric-like checks.
- **Face.** Use `shared-look.png` for the open eyes and `pip-on-bag.png` for sleep. The eye is a stepped arc over a dark oval with one small white catchlight. In sleep, two short curved marks. Keep the tiny triangle nose, small fork of the mouth and a pair of short cheek marks. A slight head tilt or one ear turning conveys curiosity.
- **Input.** `--pip` extracts a single drawing from `pip_cat/references/Pip-Pixel-Guide.pdf`. Use a full view plus an optional expression for a new action. For close faces, the expression alone can suffice.

| Purpose | View names |
| --- | --- |
| Turnaround | `front` seated, `quarter`, `profile`, `rear-quarter`, `back` |
| Body language | `stride`, `look-back` with a raised paw, `waiting` seated and looking up, `asleep` curled |
| Expression | `neutral`, `tilt`, `listening`, `focus`, `blink`, `chirp` |

## Posing outside the reference set

Describe one action and its supports. Use a visually similar contact from another drawing even if the location changes. The two figures in `shared-look.png` show the scale of the faces, `after-hours.png` shows the pair from a distance and `pip-on-shoes.png` shows foreshortening and contact with shoes. Preserve scale at the selected depth.

- **Stretch.** Two hind paws on the floor, pelvis over the feet, spine inclining to the ledge. Set both forepaws side by side on the same visible top plane. The sill edge continues under them. Check for a strip of air under either paw.
- **Carrying.** Trace a continuous back from head through ruff, shoulders and hips to tail. Show enough of the torso to explain the weight. Set the chest and rump on the supporting forearms. Trace wrists back to elbows. Distinguish fingers from toes where they overlap.
- **Walking or kneeling.** Identify which leg bears weight. Bend joints toward the action. Ground a planted sole or knee on the same plane as its contact shadow. A raised limb needs plausible balance.
- **Review.** Count limbs, including occluded ones. A seated Pip's front paws meet, with two tiny ticks for toes. Check lens transparency, ear orientation, white blaze and the paw-to-surface boundary at full resolution. If a pose keeps drifting, use the closest face and pose in separate inputs with explicit roles. Let the silhouette and negative space carry the action.
