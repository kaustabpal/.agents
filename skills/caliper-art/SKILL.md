---
name: caliper-art
description: Illustrate Pip, Caliper and their world in three-ink pixel manga. Use for character scenes, empty places, first-person phone photos Caliper might share on X, Caliper Dynamics blog illustrations, OG cards, banners and 404 art. Reuse an existing scene as a share card or prepare a reference-guided prompt.
---

# Caliper art

A scene description is enough. When asked for artwork, infer the camera, cast and light and produce the illustration. For a prompt, review, finish or share-card crop, do just that task. Resolve `art.py` beside this file. The source library defaults to `~/Developer/caliper_studio`. Supply `--studio /path/to/caliper_studio` if it moved.

Caliper and Pip are the main characters. Caliper works as an ML engineer and lives with his wife and their cat, Pip. For character-led scenes or a photo from Caliper’s perspective, consult `~/Developer/caliper_web/CALIPER_CHARACTER.md` when available. Use it as background for his routine, motives and humour. The user’s scene and studio artwork guide the composition and likeness. Translate the relevant detail into a visible action. Keep the biography, account handle and website address out of the image prompt.

**Reading.** Caliper usually reads on his phone or iPad. Choose one for the moment and name it in the scene. A phone suits a crowded metro or a short post. An iPad suits a longer paper or diagram when seated. Honour an explicitly requested medium. Keep notebooks available for sketching and taking notes.

**Relative size.** Pip is a 5 kg, 18-month-old male cat. For a wide shot, compare him with something at his depth before drawing. Preserve his compact shape and make him legible through contrast. Choose a single [Pip pose](references/field-guide.md#pip) and use the supplied originals for his face and markings.

**Caliper’s desk.** When his 27-inch monitor or desk hardware is visible, use [the hardware references](references/world.md#calipers-workstation). Add `--workstation full` for his Keychron K8 tenkeyless keyboard or mouse, or `--workstation monitor` for a close view of the monitor and light bar. Describe what is on screen for this scene. The paper in the references is an example. Leave the gear out of unrelated scenes.

**Visual standard.** Use the supplied studio drawings for a stylized 2D manga image. The wide desk scene shows the intended step size and mass of empty charcoal. The portrait sets Caliper’s glasses, hair and facial planes. For close views of Pip, match the bag, shoes and shared-gaze drawings. Use flat graphic shapes and ordered dot fields. Avoid photographic anatomy, fur strands, volumetric light, dense grain and polished 3D shading. Keep the earlier shoelace study's light placement as a composition cue only.

## Choose the viewpoint

- **A scene about them.** Show the requested action from outside. An image of Caliper taking a photo can show Caliper and the phone.
- **A photo he took.** Use `--pov` for the view through his **iPhone 18 Pro**. Keep Caliper behind the camera. Choose `--lens` (`13mm`/0.5x, `24mm`/1x default, `28mm`/1.2x, `35mm`/1.5x, `48mm`/2x, `100mm`/4x, `200mm`/8x, or `macro`) to match how far away the subject is and how tightly it should be framed; see [Caliper’s camera](references/world.md#calipers-camera-iphone-18-pro). A snapshot for his personal X account can show just Pip, an ordinary detail or a street scene with a clear focal subject. Give the camera a physical position, a direction and something specific he noticed. Show only what could be in that frame. Translate the lens into crisp drawn perspective and framing—crisp manga speed lines or horizontal motion streaks clipped to moving trains/windows are fine, never photographic bokeh, lens flare or camera UI. Keep the same pixel art.
- **A view of the world.** The place can carry the whole scene. Respect the requested location, time and weather, including outside the city. Choose a first-person or observer view according to the brief.
- **A blog card.** Post share cards are street or world photos Caliper clicked on his phone—not technical diagrams or forced topic metaphors. If the user names a photo or asks to reuse a moment, start with the existing file and follow [photo to share card](references/world.md#photo-to-share-card). For a new post card or site graphic, see [editorial and site work](references/world.md#editorial-and-site-work). A social photo can become a card later. Deliver both sizes only when requested.

## Plan the shot

1. Read [the world guide](references/world.md) for the look and scene choices. For a character shot read [the character guide](references/field-guide.md). Interpret “a photo of their world” as an illustration in this style. Follow explicit scene directions. Do not force a technical post into a literal diagram or metaphor on a share card unless explicitly requested.
2. Identify who is **visible**. “Pip and Caliper’s city” names the setting. An empty platform uses a world image alone. “Pip waiting for Caliper” can show Pip alone if Caliper is off camera. For a snapshot of Pip use `--pov --pip` with the pose. For Pip on his shoes use `--style shoes --caliper 009 --pip` followed by the pose. A named photographer alone never calls for a portrait. Include other residents only when called for.
3. Choose one style image by shot size from the world guide, then the closest original view of each visible character. Use `study` for a full view of both characters by the desk, `after-hours` for wide pairs, `portrait` for Caliper, `curl` for Pip, `shoes` for top-down contact and `meeting` for close pairs. For an empty place choose a world plate. For a shot of the workstation alone, omit `--style` to use the hardware drawing by itself. For a new pose, specify the camera, silhouette, balance and exact points of contact. State what is hidden. Where a window frames a view, establish its boundaries and which side contains the exterior. Keep the scene concise.
4. Run `shot`. It prints an ordered list of local image paths and a matching prompt. Use `--caliper` with a view number and `--pip` with a pose. Each can take one additional face or expression view when needed. Without `--caliper` or `--pip`, `--figure` defaults to `street` (keeps whatever human, animal or object subject you described); use `--figure anonymous` for a silhouetted passerby, `--figure character` for distinct residents, or `--figure none` only for strictly uninhabited scenes.

```sh
art="$HOME/.agents/skills/caliper-art/art.py"
python3 -B "$art" shot --pov --lens 24mm --style shelter \
  --scene 'From the end of a bench on an empty platform, rain has filled a single footprint beside the tactile strip. The canopy light reflects in it.'
python3 -B "$art" shot --style study --caliper 003 --pip sit-front --workstation full --format card \
  --scene 'From the hall, the dark door frames Caliper typing in profile. Only Pip notices the visitor. He sits by the desk leg, paws level with the shoes. His ears fall just below the seat of the chair.'
python3 -B "$art" shot --pov --lens 28mm --workstation full \
  --scene 'From his chair, the loss curve on the monitor has finally dipped. The light bar picks out the top edges of the keys.'
python3 -B "$art" shot --style train --caliper 004 \
  --scene 'On the morning metro, Caliper stands with one hand on the pole. His thumb pauses mid-scroll as he rereads a paragraph on the phone in his other hand.'
python3 -B "$art" shot --pov --lens 24mm --style shoes --caliper 009 --pip asleep \
  --scene 'Looking straight down just before leaving for work. Pip is fast asleep across both laced shoes. His chin sinks into the upper of one shoe and his hindquarters rest on the other.'
python3 -B "$art" shot --style after-hours --caliper 014 002 --pip asleep --size 1800x1080 \
  --scene 'In a night train Caliper cradles the sleeping cat across both forearms. Pip’s chin rests on the folded paws. The back curves into a heavy tail over his sleeve.'
```

## Make the image

- Inspect the chosen images with the host’s image viewer (`view_image` in Codex). Verify angle, clothes, markings, relative size and direction of gaze. Adjust any conflicting prompt detail. Remove hidden costume detail if it pulls the camera out. Preserve user-specified aspect, cast and framing.
- Use the host's built-in image tool to re-stage the selected artwork (in Pi, use `generate_image` with `model: "flux2-klein-4b-edit"` and `referenceImages` for multi-reference `shot`s, or `image` + `imageStrength` for single-image `img2img`). Supply the actual images, in the printed order, as reference inputs for a reference edit. Use the printed `prompt`, refined for the request. Keep local paths out of the prose. The first drawing guides the print and light. Identity drawings control the faces, build and markings. For an edit to a specific picture make that the first input, label it the edit target, renumber the other roles and state precisely what to preserve. Follow the host's attachment rules for chat images.
- **Inspiration vs. restyle with reference photos:** With local `flux2-klein-4b-edit`, passing an external photo in `--image-paths` / `referenceImages` preserves its exact layout. Pass the photo as Image 2 only when you want an exact restyle of that photo. When using a photo only for mood, lighting or subject inspiration (to build an original Caliper-world scene), leave the photo *out* of `referenceImages`, anchor only on a Caliper studio plate (e.g. `04-Bus-shelter.png`), and describe the fresh composition in prose.
- For a sequence, keep the original references, grid, screen direction, wardrobe and relative size consistent. Use an approved previous image for continuity where helpful. Return to the originals with each new pose. If asked for literal pixel preservation, reuse the source where possible and verify preserved regions before claiming an exact match.
- If a reference is unavailable, locate the studio or inspect the source PDF. For a prompt-only request return the brief and identify the inputs. If image generation or image inputs are unavailable, report the limitation and give the usable brief and references. Keep any text-only approximation explicit. `art.py prompt --figure none|pip|caliper|both|anonymous|character|avatar --scene '…'` works without image dependencies. `avatar` is the legacy Caliper name.

## Inspect, correct and deliver

Check the raw image **before** finishing. Follow each limb through to its support. Inspect the actual pixels at the hands, paws, feet and object edges. Check weight, shadows, occlusion, reflections and the edges of windows. Compare the faces, line weight, halftone pitch and silhouettes against the selected views. Reject naturalistic modelling and any mismatched pixel grids. Plain clear glasses, no sparks. Compare Pip’s apparent size with nearby objects. At the desk, check the keyboard layout, mouse position, light bar attachment and screen content. Verify any requested text against the supplied wording. Fix a local error with a focused edit using the candidate and the relevant original views. Preserve the successful parts, then recheck the whole frame. If the pose itself fails, recompose from the originals with clearer support and overlap.

For a finish-only request start here with the supplied file. Preserve the raw output. Finish to a fresh PNG using the same shape as the brief.

```sh
python3 -B "$art" finish "$raw" --size 1800x1080 --pixel 2 --palette-only -o "$output"
```

- For a phone shot, `--pov` defaults to 1200×900. Finish with `--format photo` or the requested size. For other shots match the reference aspect where suitable. Use `--size 1254x1254` for square close shots. Default `--format card` is 1200×630 and automatically wraps the `1168×598` three-ink art (with `16px` pixel-stepped rounded inner corners) in an equal `16px` `--plate` (`#d2d2d2`) mat border on all four sides, zero text on the border (pass `--no-mat` only when a borderless 1200×630 is explicitly needed). `--format banner` is 1500×500. Use `--size WIDTHxHEIGHT` for other orientations and sizes. Use `--anchor left|center|right` and `--vertical-anchor top|center|bottom` to place the crop. Recompose if needed. The helper checks all ink values, dimensions and the 300 KB limit for cards and banners, and refuses overwrites.
- Use `--palette-only` to keep clean existing dots. Omit it to create ordered halftones from intermediate tones. Start with `--pixel 2`. Try 1 for lost facial marks or 3 for a coarser source grid. Use `--nearest` only for aligned art. Finishing needs Pillow. Pip's PDF also needs Poppler’s `pdfimages`. The helper extracts the selected native drawings into a temporary folder.
- **Optical lens warps (`--warp`):** Pass `--warp wide` (96° subtle outward barrel), `--warp fisheye-full` (138° full-frame diagonal fisheye), or `--warp fisheye` (152° circular fisheye on charcoal), with optional `--fov DEGREES`. `art.py finish` always applies the optical warp *before* Bayer dithering so the square pixel grid stays crisp. All optical warps bend outer straight lines **outward away from the center** (real barrel distortion—never inward pincushion). For a distortion-free `0.5x` (`13mm`) rectilinear look where the center recedes further away and vertical poles stay straight, widen the scene during generation (`--lens 13mm`, optionally generating at `1.25×` resolution like `1280×1280` before finishing to `1024×1024`).
- Inspect the finished PNG at full size and as a thumbnail. Confirm that the physical contacts and eyes survived and the action reads under a single light. Deliver the PNG with its path, size, and any material limitation. Keep the source drawings intact. Website changes and publication require a separate request.
