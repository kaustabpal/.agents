# Caliper’s world

The original character and scene drawings in `style_references/` set the graphic language. The studio's `Caliper-Style-Guide.pdf` supplies the three inks and city rules. Caliper’s home base is Bengaluru. His usual setting is a quiet present-day city after dark. A trip, another city or a stretch of countryside belongs in the same world. Preserve the place and time the user describes. Carry the ink, shapes and lighting across locations. If the location matters, use specific observed details of its architecture, transit or landscape. Avoid inventing a landmark, sign or travel history.

## What Caliper notices

Caliper wants to understand how a language model works down to each component, and to build something people can use. A small mismatch between what he expected and what happened will hold his attention. His finger holds his place on an iPad diagram while he looks back at the result. Let a specific gesture carry his curiosity or doubt.

Use the time of day to pick a plausible action when the brief leaves it open.

- **Before work.** In his uninterrupted hour he builds or tests one thing. A scene could catch him trying the same input again as daylight reaches the desk.
- **Commute.** He walks to the metro. On the train he reads a post on his phone or studies a paper on his iPad, turning a problem from the morning into a question for later. For a photo taken with his phone, show what made him stop reading and raise the camera. The same phone cannot also be in his hand in the picture.
- **Work.** He pays attention to how systems behave when they break. A pause to check a detail or take a note suits him.
- **Home.** He usually gets back by five. Evenings are for studying LLMs and AI agents, checking an explanation or working through a practical idea. His wife and Pip share that home. Include each only when the scene calls for them.

On X, @caliperdynamics shares what caught his attention while it was happening. It could be an unfinished experiment, an unexpected sight or a delay caused by Pip. On caliperdynamics.com he explains what he has worked out from first principles, one component at a time. A photo can make the journey from discovery to explanation. When reusing it, keep the original observation intact. Let ordinary life stand on its own when the scene has no technical theme.

Think in terms of who saw the moment. “Caliper at a station” permits a view of him. “The station Caliper photographed on his way back” means the reader is standing where he stood. A scene for X can use either viewpoint when specified. If described as a personal snapshot, start with `--pov`. For an ordinary view of an empty place use the most revealing camera position.

- Compose from the platform edge, a seat, the stair landing or the doorway within reach. Choose one detail that made him stop. A window frame near the lens or a table edge at the bottom can establish his position. Keep verticals and perspective plausible. A casual photo can be level and still.
- From his desk chair, look down past the notebook at a cup leaving a wet ring. From his seat on a train, look through glass at a lit balcony. From standing height look down at Pip stretched across the laces of his shoes. Each is a different physical view.
- When the phone is the camera, keep it and its controls outside the frame. In an observer view, the phone can be the object he is reading. Omit social overlays, captions, handles and timestamps. Include a reflection or part of Caliper only if it belongs to that view. For a visible hand, adjust the cast sentence to allow precisely that hand, then follow the wrist to the near edge. Use only a relevant detail reference. Check that the photographer could actually hold the phone from the implied position.
- When the shot is about daily life, keep AI symbolism, screens and work props incidental to the request. Keep the drawing stylized even when the user calls it a photo. The camera sets framing, height and timing.

### Caliper’s camera (iPhone 18 Pro)

When `--pov` is used, Caliper is shooting on his **iPhone 18 Pro** (48MP Pro Fusion camera system). Pick `--lens` deliberately so the perspective and framing match what he is looking at. If omitted, `--pov` defaults to `24mm` (`1x`). Both focal-length names and zoom aliases (`0.5x`, `1x`, `1.2x`, `1.5x`, `2x`, `4x`, `8x`) are accepted by `art.py`.

| `--lens` | Zoom | iPhone 18 Pro hardware | Best for | Pixel-manga optical cue |
| --- | --- | --- | --- | --- |
| `13mm` | `0.5x` | 48MP Fusion Ultra Wide (ƒ/2.2, 120° FOV) | Tight transit interiors, corridors, towering architecture, full-room context | Expansive FOV, steep converging lines, strong near-edge scale, crisp front-to-back detail |
| `24mm` | `1x` (default) | 48MP Fusion Main (variable ƒ/1.48, ƒ/1.8, ƒ/2.8, ƒ/4.0) | Everyday phone snapshots: commute, streets, desk, Pip in a room | Natural smartphone wide-angle depth, balanced context, crisp shapes across the frame |
| `28mm` | `1.2x` | 48MP Fusion Main crop | Casual street and workstation framing | Slightly tighter wide-normal FOV, tidier verticals, less edge stretch |
| `35mm` | `1.5x` | 48MP Fusion Main crop | Documentary moments, seated subjects, café or platform details | Classic reportage proportion, minimal distortion, clear subject-to-room separation |
| `48mm` | `2x` | 12MP optical-quality Main crop (variable ƒ/1.48–ƒ/4.0) | Isolated objects, desk still lifes, Pip across a table without clutter | Normal eye-level proportion, flat verticals, quieter simplified background ink |
| `100mm` | `4x` | 48MP Fusion Telephoto (tetraprism, ƒ/2.8) | Across a platform, down a street, distant windows, tight Pip portraits | Compressed foreground/background planes, near-parallel verticals, sparse distant dots |
| `200mm` | `8x` | 12MP optical-quality Telephoto crop (ƒ/2.8) | Far architectural layers, skyline slices, distant lamps or rooftops | Strong long-telephoto flattening, tightly stacked graphic planes |
| `macro` | Close-up | 13mm Fusion Ultra Wide autofocus macro | Inches away: paws, coffee cup rim, raindrop, keycaps, notebook grain | Exaggerated near-object scale with the background falling quickly into sparse dots and charcoal |

Keep the optical language strictly **geometric and graphic**: express focal length through field of view, perspective convergence, foreshortening, and how quickly distant shapes simplify into sparse ordered dots or flat charcoal. Crisp manga speed lines and horizontal exterior motion streaks clipped to moving trains or windows are welcome when showing speed; never add smooth photographic bokeh blur, lens flare, vignette, or chromatic aberration.

When adding curved wide-angle or fisheye lens optics in post, use `art.py finish --warp wide|fisheye-full|fisheye` (with optional `--fov`) on the **pre-dither raw render** so Bayer dithering runs cleanly after the warp. Real wide-angle and fisheye optics bend outer straight lines **outward away from the center** (barrel distortion)—never inward pincushion. For distortion-free `0.5x` (`13mm`) rectilinear framing where the center recedes further away and poles remain straight, pull the camera physically wider during generation rather than warping a narrow crop.

## Caliper's workstation

Use the two supplied drawings in `style_references/` when the hardware is in view. Choose one with `--workstation`. For a phone shot from his chair use `--pov` as well. With a visible character the helper adds the hardware after the likeness references. Keep their original proportions and the scene’s drawing style.

- **`monitor`** uses `workstation-monitor.png`. The single 27-inch landscape monitor has a slim bezel, a central rectangular stem and a broad low foot. A short bracket clips a long rounded light bar to the top centre. Its bright underside spans about two thirds of the screen width.
- **`full`** uses `workstation-full.png`. The dark Keychron K8 sits just left of centre in front of the monitor. Keep its tenkeyless layout, separate function row, Command and Option keys, six-key navigation block, inverted-T arrows and no numeric keypad. A rounded dark mouse with a scroll wheel sits just to its right from Caliper’s seat.

Rotate the layout with the viewpoint. A camera behind the monitor sees its back. Let hands overlap the correct keys and rest the mouse and monitor foot on the desk. Keep the mug and window optional. Use `--style desk` alone for the notebook still life.

The display changes with the story. A different research paper, a code editor, a graph or a sleeping screen all fit. For a paper, suggest the layout with small ink lines unless the user supplies specific wording. Never copy the sample title, author or contact information by default. Keep any requested text inside the display and check it at delivery size.

## Choose one scene image

Use these names with `art.py shot --style`. An empty scene image works for *any* cast. `--style auto` selects a starting point by cast. Set a name explicitly when the camera distance matters. A populated scene requires its visible characters. Choose by camera distance, materials and light. Tell the image model which original elements to remove when the location changes.

| Name | Visible cast | What to borrow |
| --- | --- | --- |
| `shelter` | Empty | One lit patch on concrete, thin glass edges and a dark approach. Platforms, underpasses, shopfronts. |
| `river` | Empty | Very wide view, low thin horizon and tiny lit windows. Bridges, skylines, rail lines. |
| `balcony` | Empty | A view through an opening. Foreground frame, receding streets and a distant river. |
| `desk` | Empty | Close still life. Light across paper, thin reflected rim, sparse steam. |
| `canopy` | Empty | Use for parks, gardens, tree-lined streets and leafy views from indoors. Layered crowns and pools of light from Cubbon Park. |
| `study` | Both | **Room scale.** The supplied `study-scale.png` shows Caliper seated from head to shoes, Pip beside the chair, the floor and the desk. Leave the sample branding out of the scene. Follow the hardware references for equipment. |
| `after-hours` | Both | **Wide master.** Small figures, clean hard-edged ink shapes and a pool of ordered light. Use for a wide two-shot anywhere in the city. |
| `portrait` | Caliper | **Portrait master.** Matte square frames, solid serrated hair, white face and restrained silver planes. |
| `curl` | Pip | **Pip close-up.** Tucked paws, curved white muzzle and large dark tail. |
| `shoes` | Both, feet only | **Overhead.** Weight on the shoes, a cat seen from above. Specify a single full-body Caliper drawing for the footwear. |
| `meeting` | Both | **Close interaction.** Relative head sizes, eye lines, quiet expressions and screened midtones. |
| `train` | Caliper | Head and shoulders, strong profile beside a dark window. |
| `stairs` | Caliper | Wide full-body rear silhouette, lamp and concrete treads. |
| `rest` | Pip | Vertical close view, bands of light across a sleeping cat. |
| `bag` | Pip | Wide interior with small sleeping silhouette and a window. |
| `gaze` | Both | Close eye contact and the scale of their faces across a desk. |
| `rooftop` | Both | Seated from behind, quiet sky, adjacent silhouettes. |
| `riverwalk` | Both | Vertical cat-height view, wet reflections and a human shoe for scale. |

Use the supplied drawings above for the corresponding camera distances. The kneeling shoelace study in `pose_studies/` guides one pool of light and dark framing only. Refer to it visually for composition if helpful. Exclude the older scenes in `pose_studies/` by default. They vary in rendering and can push the model toward realism. Use individual Pip pose crops from the character guide when helpful. The city drawings come from `world/`, `caliper/references/` and `pip_cat/references/`. The helper uses the three-ink versions of Gaze, Bag and Riverwalk embedded in Pip’s guide. For a place without characters, exclude character pictures even when the place is a regular location for them.

## Trees, gardens and Bengaluru streets

For greenery, use `--style canopy` with the original `style_references/cubbon-canopy.png`. Add `--pov` when Caliper took the picture. Keep the scene's own viewpoint, season and light. If a close character study needs a different first reference, use the canopy only as a supporting reference for visible foliage.

- Connect nearby trunks, limbs and leaves into one dark shape. Let a few distinct leaves cross the light. Screen the next row of crowns in silver and leave air between distant trees. On a sunny day let a few patches of light land on the ground. At night a street lamp can pick out a single branch.
- Show size with a kerb, bench or other object sharing the ground plane. Check that trunks meet the earth, leaves connect to stems and outdoor shapes stop at any opaque window frame. Avoid bare claw-like limbs, stacks of round tufts, individual bark strokes and dense sketch marks.
- `world/greenery/` has optional studies of a trailing money plant, broad leaves and a five-petal flower. Choose just the relevant plant for a close-up. The five drawings in `world/bengaluru/` are location studies. Use them for staging and check specific architectural details against the place when accuracy matters.
- For moving vehicles, establish the direction of the road from the kerb and lane markings first. Aim the vehicle’s long edges towards the same vanishing point. When it recedes diagonally, shorten the visible side, reveal a little of the rear and place the front contact patch farther up the road. Keep the uprights vertical. Check tyre contact, shadows and wet reflections together at delivery size.
- See the auto-rickshaw in `world/bengaluru/05-vidhana-soudha.png` for a slight rear angle. Keep the open passenger bay under the curved roof, a seated driver and a projecting mudguard over one front wheel. Let the viewpoint determine which rear wheels show. Include traffic only when it fits the shot.

## Print and light

- Three inks throughout, including portraits. Charcoal `#0F0E13` carries the void, hair, rims and deep shadows. Silver `#A0A0A0` models half-light. White `#FFFFFF` defines the lit plane. Keep faces economical with a few simple planes. A dark side may disappear completely.
- Draw contours in small one-cell steps. Break the unlit side. Use a few short strokes to separate overlapping forms. All screentone belongs to one square grid fixed to the page. Pack white and silver dots near the light. Thin silver dots into charcoal farther away. Reject wavy fabric-like checks, uniform noise, smooth glows, large grey panels and heavy retro sprites.
- Pick one cool source. Name the surface catching the most light. Use broken narrow highlights on nearby edges. Keep half-tones visibly constructed from regular squares. Avoid the diffuse, noisy modelling of a photographic surface. At thumbnail size the lit area should read as a single group surrounded by calm darkness.
- Let lines converge and details thin with distance. Use material details already belonging to this setting. For a platform, the lit lip, tactile paving and receding rails can be enough. Keep unrelated figures, lettering, badges and decorative props out.
- Check physical layers. A view through a window ends at the inside of its frame. Carry the sill beneath the paws, the frame behind the head, and the glass behind both. Keep exterior marks off opaque surfaces. Align reflections beneath the objects that cast them and shadows away from the light. Trace rails to their supports and follow receding lines to a common horizon.
- Favour natural, unbalanced street-photo framing—let shadows breathe without forcing an entire side or half of a wide frame into empty charcoal. Let vertical shots breathe above or below. At 1200×630 the distance studies use a 600×315 grid enlarged 2×, the framed balcony 400×210 enlarged 3×. Preserve the reference's apparent stroke width at delivery size.

## Photo to share card

A photo for @caliperdynamics can later illustrate a post on caliperdynamics.com. Preserve the moment that connects them. For example, a row of lit windows reflected in a puddle could later accompany a post about repetition. The reflection has to survive the crop.

When a new shot might serve both uses, favour a 4:3 landscape photo when it suits the scene. Keep faces, contact points and the telling detail in the middle 70% of its height when practical. With a 1200×900 original the centred 1200×630 crop removes 135 pixels from the top and bottom. Respect an explicit portrait or square composition.

For an existing photo, locate the actual original, inspect it, and identify the detail that should survive. When the user supplies the image, treat it as the source. When creating both versions, finish the full image first. Use separate paths for the two outputs. For an existing three-ink photo start with the second command.

```sh
python3 -B "$art" finish "$raw" --format photo --pixel 2 --palette-only -o "$photo"
python3 -B "$art" finish "$photo" --format card --vertical-anchor center --nearest --pixel 1 --palette-only -o "$card"
```

For a 1200×900 finished three-ink PNG, the second command preserves the retained pixels. Move the framing vertically with `--vertical-anchor top` or `bottom`, or horizontally with `--anchor` for wider sources. For other sizes inspect the resampled grid for interference patterns. Compare the photo and card at full size and thumbnail size. Preserve perspective, weather, light, expression and the detail Caliper photographed. If all crops sever the subject, extend the dark side margins in a separate edit with the original composition protected. Identify any extension in the handoff. Avoid adding a new metaphor, title, invented cast or social UI. Return the requested file(s) and keep the original available.

## Editorial and site work

Blog post share cards (`og:image`) are street or world photos Caliper clicked on his phone (`--pov`)—observational slices of his city and everyday surroundings, not technical diagrams, UI, or forced visual metaphors. The X post text and article title explain the technical topic; the card carries mood and Caliper's world. A subtle visual echo of the post is welcome if it happens naturally, never required. Describe the visible scene alone and exclude private details and local paths from the prompt.

- Home entry uses `--style river --scene-type bridge` for the arched walkway and railings leading into the moonlit skyline.
- The 404 uses `--style shelter --scene-type dead-end` for an alley terminating at a blank wall under one lamp.
- For post cards, shoot from Caliper's perspective (`--pov` with an intentional `--lens`) and anchor every scene on a clear focal subject—any human (use `--figure anonymous` for a silhouette or describe a distinct resident with `--figure street`), animal, or object in an interesting situation or pool of light—so it reads as street photography rather than an empty backdrop. Let the scene fill the wide `1200×630` frame naturally like a real street photo; do not force the opposite half into empty charcoal (omit `--side` unless a specific composition calls for it). Keep the subject inside the final `1168×598` inner crop—`art.py finish --format card` automatically wraps every `1200×630` share card in an equal `16px` `--plate` (`#d2d2d2`) mat border on all four sides with `16px` pixel-stepped rounded inner corners and zero text on the border. For a banner ask for extra space above and below if the model cannot render 3:1.

If asked to install website assets, consult that repository's current `AGENTS.md` and `DESIGN.md` for naming, placement, front matter and checks.
