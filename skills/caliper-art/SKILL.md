---
name: caliper-art
description: Illustrate scenes in three-ink pixel manga. Use for first-person phone photos, street and city scenes, blog illustrations, OG cards, banners and 404 art. Reuse an existing scene as a share card or prepare a reference-guided prompt.
---

# Three-ink pixel manga

A scene description is enough. When asked for artwork, infer the camera, light and subject and produce the illustration. For a prompt, review, finish or share-card crop, do just that task. Resolve `art.py` beside this file. The source library defaults to `~/Developer/caliper_studio`. Supply `--studio /path/to/caliper_studio` if it moved.

**Visual standard.** Use the supplied studio drawings for a stylized 2D manga image. The style plates set the graphic language: flat graphic shapes and ordered dot fields. Avoid photographic anatomy, volumetric light, dense grain, smooth 3D shading, bokeh and lens flare. Keep one square pixel grid fixed to the page. The studio's `Caliper-Style-Guide.pdf` supplies the three inks and city rules; `references/world.md` holds the scene, lens and share-card guidance.

**Desk and hardware.** When a desk or workstation is visible, use [the hardware references](references/world.md#desk-and-workstation). Add `--workstation full` for a monitor with a tenkeyless keyboard and mouse, or `--workstation monitor` for a close view of the monitor and light bar. Describe what is on screen for this scene. Leave the gear out of unrelated scenes.

**People and objects.** Use `--figure` to say who is in the scene: `street` (default) keeps only the people, animals or objects described; `anonymous` renders a passerby as a silhouette; `character` gives described people individual silhouettes and contemporary clothing; `none` keeps the scene strictly uninhabited. There is no character reference sheet: describe what is visible and let the scene carry it.

## Choose the viewpoint

- **A scene from outside.** Show the requested action from outside. An image of someone taking a photo can show the person and the phone.
- **A first-person phone photo.** Use `--pov` for a first-person snapshot through a phone camera. Keep the photographer behind the lens. Choose `--lens` (`13mm`/0.5x, `24mm`/1x default, `28mm`/1.2x, `35mm`/1.5x, `48mm`/2x, `100mm`/4x, `200mm`/8x, or `macro`) to match how far away the subject is and how tightly it should be framed; see [phone camera lenses](references/world.md#phone-camera-and-lenses). Give the camera a physical position, a direction and something specific the photographer noticed. Show only what could be in that frame. Translate the lens into crisp drawn perspective and framing—crisp manga speed lines or horizontal motion streaks clipped to moving trains/windows are fine, never photographic bokeh, lens flare or camera UI. Keep the same pixel art.
- **A view of the world.** The place can carry the whole scene. Respect the requested location, time and weather, including outside the city. Choose a first-person or observer view according to the brief.
- **A blog card.** Post share cards are street or world photos taken from a first-person phone view (`--pov`), not technical diagrams or forced topic metaphors. If the user names a photo or asks to reuse a moment, start with the existing file and follow [photo to share card](references/world.md#photo-to-share-card). For a new post card or site graphic, see [editorial and site work](references/world.md#editorial-and-site-work). A social photo can become a card later. Deliver both sizes only when requested.

## Plan the shot

1. Read [the world guide](references/world.md) for the look, lenses and scene choices. Interpret “a photo of this place” as an illustration in this style. Follow explicit scene directions. Do not force a technical post into a literal diagram or metaphor on a share card unless explicitly requested.
2. Identify what is **visible**. An empty place uses a world plate alone. Describe the people, animals or objects that belong in the scene and select `--figure` accordingly. Include other residents only when called for.
3. Choose one style plate from the world guide (`shelter`, `river`, `balcony`, `desk`, `canopy`). Use `--style auto` when no single plate matters. For a shot of the workstation alone, use `--workstation` and omit `--style`. For a new composition, specify the camera, silhouette, balance and exact points of contact. State what is hidden. Where a window frames a view, establish its boundaries and which side contains the exterior. Keep the scene concise.
4. Run `shot`. It prints an ordered list of local image paths and a matching prompt. Choose the focal length with `--lens`, or a fixed scene with `--scene-type`. `--figure` sets the cast. Use `--side` only when the composition calls for empty space on a wide frame.

```sh
art="$HOME/.agents/skills/caliper-art/art.py"
python3 -B "$art" shot --pov --lens 24mm --style shelter \
  --scene 'From the end of a bench on an empty platform, rain has filled a single footprint beside the tactile strip. The canopy light reflects in it.'
python3 -B "$art" shot --style desk --workstation full \
  --scene 'From the chair, a notebook page sits under the light bar, one equation rewritten twice. The loss curve on the monitor has finally dipped.'
python3 -B "$art" shot --pov --lens 28mm --workstation full \
  --scene 'From the chair, the loss curve on the monitor has finally dipped. The light bar picks out the top edges of the keys.'
python3 -B "$art" shot --style shelter --figure anonymous --pov \
  --scene 'A lone passerby waits under the bus shelter, collar up, phone lighting their face.'
python3 -B "$art" shot --pov --lens 48mm --style canopy \
  --scene 'Morning light lands in a few patches on the pavement under a row of trees. One branch moves.'
python3 -B "$art" shot --style desk --format card \
  --scene 'A cup leaves a wet ring on a notebook page beside a closed pen. One lamp catches the rim.'
```

## Make the image

- Inspect the chosen images with the host’s image viewer (`view_image` in Codex). Verify angle, clothes, markings, relative scale and direction of gaze. Adjust any conflicting prompt detail. Remove hidden costume detail if it pulls the camera out. Preserve user-specified aspect, cast and framing.
- Use the host's built-in image tool to re-stage the selected artwork (in Pi, use `generate_image` with `model: "flux2-klein-4b-edit"` and `referenceImages` for multi-reference `shot`s, or `image` + `imageStrength` for single-image `img2img`). Supply the actual images, in the printed order, as reference inputs for a reference edit. Use the printed `prompt`, refined for the request. Keep local paths out of the prose. The first drawing guides the print and light. Identity drawings control the faces, build and markings. For an edit to a specific picture make that the first input, label it the edit target, renumber the other roles and state precisely what to preserve. Follow the host's attachment rules for chat images.
- **Inspiration vs. restyle with reference photos:** With local `flux2-klein-4b-edit`, passing an external photo in `--image-paths` / `referenceImages` preserves its exact layout. Pass the photo as Image 2 only when you want an exact restyle of that photo. When using a photo only for mood, lighting or subject inspiration (to build an original scene), leave the photo *out* of `referenceImages`, anchor only on a studio plate (e.g. `04-Bus-shelter.png`), and describe the fresh composition in prose.
- For a sequence, keep the original references, grid, screen direction, wardrobe and relative size consistent. Use an approved previous image for continuity where helpful. Return to the originals with each new pose. If asked for literal pixel preservation, reuse the source where possible and verify preserved regions before claiming an exact match.
- If a reference is unavailable, locate the studio or inspect the source PDF. For a prompt-only request return the brief and identify the inputs. If image generation or image inputs are unavailable, report the limitation and give the usable brief and references. Keep any text-only approximation explicit. `art.py prompt --figure none|street|anonymous|character --scene '…'` works without image dependencies.

## Inspect, correct and deliver

Check the raw image **before** finishing. Follow each limb through to its support. Inspect the actual pixels at the hands, feet and object edges. Check weight, shadows, occlusion, reflections and the edges of windows. Compare the line weight, halftone pitch and silhouettes against the selected views. Reject naturalistic modelling and any mismatched pixel grids. At the desk, check the keyboard layout, mouse position, light bar attachment and screen content. Verify any requested text against the supplied wording. Fix a local error with a focused edit using the candidate and the relevant original views. Preserve the successful parts, then recheck the whole frame. If the pose itself fails, recompose from the originals with clearer support and overlap.

For a finish-only request start here with the supplied file. Preserve the raw output. Finish to a fresh PNG using the same shape as the brief.

```sh
python3 -B "$art" finish "$raw" --size 1800x1080 --pixel 2 --palette-only -o "$output"
```

- For a phone shot, `--pov` defaults to 1200×900. Finish with `--format photo` or the requested size. For other shots match the reference aspect where suitable. Use `--size 1254x1254` for square close shots. Default `--format card` is 1200×630 and automatically wraps the `1168×598` three-ink art (with `16px` pixel-stepped rounded inner corners) in an equal `16px` `--plate` (`#d2d2d2`) mat border on all four sides, zero text on the border (pass `--no-mat` only when a borderless 1200×630 is explicitly needed). `--format banner` is 1500×500. Use `--size WIDTHxHEIGHT` for other orientations and sizes. Use `--anchor left|center|right` and `--vertical-anchor top|center|bottom` to place the crop. Recompose if needed. The helper checks all ink values, dimensions and the 300 KB limit for cards and banners, and refuses overwrites.
- Use `--palette-only` to keep clean existing dots. Omit it to create ordered halftones from intermediate tones. Start with `--pixel 2`. Try 1 for fine marks or 3 for a coarser source grid. Use `--nearest` only for aligned art. Finishing needs Python with Pillow.
- **Optical lens warps (`--warp`):** Pass `--warp wide` (96° subtle outward barrel), `--warp fisheye-full` (138° full-frame diagonal fisheye), or `--warp fisheye` (152° circular fisheye on charcoal), with optional `--fov DEGREES`. `art.py finish` always applies the optical warp *before* Bayer dithering so the square pixel grid stays crisp. All optical warps bend outer straight lines **outward away from the center** (real barrel distortion—never inward pincushion). For a distortion-free `0.5x` (`13mm`) rectilinear look where the center recedes further away and vertical poles stay straight, widen the scene during generation (`--lens 13mm`, optionally generating at `1.25×` resolution like `1280×1280` before finishing to `1024×1024`).
- Inspect the finished PNG at full size and as a thumbnail. Confirm that the physical contacts and details survived and the action reads under a single light. Deliver the PNG with its path, size, and any material limitation. Keep the source drawings intact. Website changes and publication require a separate request.
