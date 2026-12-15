---
name: caliper-art
description: Create or revise illustrations from a scene description in Caliper Studio’s three-ink pixel manga style. Use for Pip the cat, Caliper the engineer, the two together, character-free views of their city, or Caliper Dynamics post cards, OG images, banners, covers and 404 art. Select matching original drawings, check new poses and physical contact, and finish a PNG or supply the requested prompt.
---

# Caliper art

A sentence is enough. Infer the camera, cast and lighting from the request. Produce the illustration unless the user asks only for a prompt, review or finish. Resolve `art.py` beside this file. The source library defaults to `~/Developer/caliper_studio`. Supply `--studio /path/to/caliper_studio` if it moved.

**Visual standard.** Use the supplied studio drawings for a stylized 2D manga image. The wide desk scene shows the intended step size and mass of empty charcoal. The portrait sets Caliper’s glasses, hair and facial planes. The sleeping bag, shoes and shared look show Pip at closer range. Use flat graphic shapes and ordered dot fields. Avoid photographic anatomy, fur strands, volumetric light, dense grain and polished 3D shading. Keep the earlier shoelace study's light placement as a composition cue only.

## Plan the shot

1. Read [the world guide](references/world.md) for the look and scene choices. For a character shot read [the character guide](references/field-guide.md). Interpret “a photo of their world” as an illustration in this style. Follow explicit scene directions. Only translate an idea into a metaphor for an editorial brief.
2. Identify who is **visible**. “Pip and Caliper’s city” names the setting. An empty platform uses a world image alone. “Pip waiting for Caliper” can show Pip alone if Caliper is off camera. A visible shoe or hand counts. Include other residents only when called for.
3. Choose one style image by shot size from the world guide, then the closest original view of each visible character. Use `after-hours` for wide pairs, `portrait` for Caliper, `curl` for Pip, `shoes` for top-down contact and `meeting` for close pairs. Use a world plate alone for an empty scene. For a new pose, specify the camera, silhouette, balance and exact points of contact. State what is hidden. Where a window frames a view, establish its boundaries and which side contains the exterior. Keep the scene concise.
4. Run `shot`. It prints an ordered list of local image paths and a matching prompt. Use `--caliper` with a view number and `--pip` with a pose. Each can take one additional face or expression view when needed. Leave both out for empty places. Use `--figure anonymous` or `--figure character` for unrelated residents.

```sh
art="$HOME/.agents/skills/caliper-art/art.py"
python3 -B "$art" shot --style shelter --side right \
  --scene 'After the last train, a strip light catches the tactile paving. Two rails converge into black. The platform is deserted.'
python3 -B "$art" shot --style curl --pip quarter tilt --size 1200x1500 \
  --scene 'Pip stretches up to a window. Both forepaws press side by side on the same broad sill. Both hind paws bear weight on the floor. The skyline is confined to the glass.'
python3 -B "$art" shot --style shelter --caliper 009 004 --size 1500x1000 \
  --scene 'Caliper kneels facing left, looking down. One knee and the opposite sole touch the platform. Both hands pull the laces of the planted shoe.'
python3 -B "$art" shot --style after-hours --caliper 014 002 --pip asleep --size 1800x1080 \
  --scene 'In a night train Caliper cradles the sleeping cat across both forearms. Pip’s chin rests on the folded paws. The back curves into a heavy tail over his sleeve.'
```

## Make the image

- Inspect the chosen images with the host’s image viewer (`view_image` in Codex). Verify angle, clothes, markings, relative size and direction of gaze. Adjust any conflicting prompt detail. Remove hidden costume detail if it pulls the camera out. Preserve user-specified aspect, cast and framing.
- In Codex use the built-in image tool to re-stage the selected artwork. Supply the actual images, in the printed order, as `referenced_image_paths` for a reference edit. Use the printed `prompt`, refined for the request. Keep local paths out of the prose. The first drawing guides the print and light. Identity drawings control the faces, build and markings. For an edit to a specific picture make that the first input, label it the edit target, renumber the other roles and state precisely what to preserve. Follow the host's attachment rules for chat images. [Pi adapter](references/pi.md).
- For a sequence, keep the original references, grid, screen direction, wardrobe and relative size consistent. Use an approved previous image for continuity where helpful. Return to the originals with each new pose. If asked for literal pixel preservation, reuse the source where possible and verify preserved regions before claiming an exact match.
- If a reference is unavailable, locate the studio or inspect the source PDF. For a prompt-only request return the brief and identify the inputs. If image generation or image inputs are unavailable, report the limitation and give the usable brief and references. Keep any text-only approximation explicit. `art.py prompt --figure none|pip|caliper|both|anonymous|character|avatar --scene '…'` works without image dependencies. `avatar` is the legacy Caliper name.

## Inspect, correct and deliver

Check the raw image **before** finishing. Follow each limb through to its support. Inspect the actual pixels at the hands, paws, feet and object edges. Check weight, shadows, occlusion, reflections and the edges of windows. Compare the faces, line weight, halftone pitch and silhouettes against the selected views. Reject naturalistic modelling and any mismatched pixel grids. Plain clear glasses, no sparks. Fix a local error with a focused edit using the candidate and the relevant original views. Preserve the successful parts, then recheck the whole frame. If the pose itself fails, recompose from the originals with clearer support and overlap.

For a finish-only request start here with the supplied file. Preserve the raw output. Finish to a fresh PNG using the same shape as the brief.

```sh
python3 -B "$art" finish "$raw" --size 1800x1080 --pixel 2 --palette-only -o "$output"
```

- For an unspecified size match the scene reference's aspect where suitable. Use `--size 1254x1254` for square close shots. Default `--format card` is 1200×630. `--format banner` is 1500×500. Use `--size WIDTHxHEIGHT` for other orientations and sizes. Use `--anchor left|center|right` for horizontal cropping. Inspect the crop, especially vertically. Recompose if needed. The helper checks all three ink values, dimensions and the 300 KB limit for cards and banners, and refuses overwrites.
- Use `--palette-only` to keep clean existing dots. Omit it to create ordered halftones from intermediate tones. Start with `--pixel 2`. Try 1 for lost facial marks or 3 for a coarser source grid. Use `--nearest` only for aligned art. Finishing needs Pillow. Pip's PDF also needs Poppler’s `pdfimages`. The helper extracts the selected native drawings into a temporary folder.
- Inspect the finished PNG at full size and as a thumbnail. Confirm that the physical contacts and eyes survived and the action reads under a single light. Deliver the PNG with its path, size, and any material limitation. Keep the source drawings intact. Website changes and publication require a separate request.
