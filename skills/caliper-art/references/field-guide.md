# Character continuity

Use the original character drawings under `style_references/` for the drawing style. Match each character to the closest *angle* first. Pose is a separate instruction. When someone looks away or is cropped, respect what is hidden. Use only the references the shot needs.

## Caliper

- **Face.** Study `caliper-portrait.png`. Black hair is one charcoal mass with short irregular steps at the crown and a distinct jagged fringe. The face tapers to a short chin. Keep an eye's width between the small ink eyes. A few flat silver pixels describe the nose, jaw or neck. The mouth is a short stepped stroke. The thick square frames have clear lenses. Keep rims matte, eyes legible, no shine, sparks, stars or flare on the glasses.
- **Gesture.** Caliper is in his twenties, 176 cm, lean and seven heads tall, with relaxed shoulders and a slight taper to the waist. His resting expression is quietly attentive, a little tired, occasionally wry. Let his eyes lead a turn. A lifted brow or a half-smile can show that he has spotted something. For the avatar, crop at the chest and use a single flat silver plane on the white face. Let other scenes use the requested framing.
- **Reading.** Prefer 004 for his lowered gaze. Add a clothing or seated reference if the body is visible. View 016 includes a printed book. Reserve it for a book scene or use only the head and shoulders. For a phone, put the fingers behind it and rest the thumb at the near edge. For an iPad, support the weight with a second hand, lap, stand or tabletop. Aim the screen toward his eyes. Suggest the content with short marks and keep the lenses clear.
- **Clothing.** Use the requested outfit. The walk-home default is a charcoal hoodie, hood down, two loose white cords, ribbed cuffs. His other looks are a white crew, a washed dark pocket tee and an open grey overshirt over white with sleeves rolled below the elbows. For full-length views check the straight faded carpenter jeans, loop on **his left** thigh, single break at the hem and white low-tops. Keep cords exclusive to the hoodie.
- **Input.** Give `--caliper` one numbered view from `caliper/references/`. For a full pose with a legible face, a second number can specify the face angle. Prefer the original turnaround and expression drawings for identity. Later studies can inform the action. The white cat in `caliper_v02_sleeping_cat.png` differs from Pip. Exclude it.

| Purpose | View numbers |
| --- | --- |
| Face | 001 front, 002 three-quarter right, 003 left profile, 004 downward, 005 chin up, 006 glance |
| Full figure | 007 front, 008 three-quarter, 009 profile left, 010 back, 011 rear three-quarter |
| Outfit | 012 white crew, 013 pocket tee, 014 open overshirt |
| Action | 015 side light, 016 printed book, 017 coffee, 018 over shoulder, 019 typing, 020 walking, 021 seated, 022 approaching, 023 folded arms |
| Other angles | 024 low angle, 025 right profile, 026 thinking, 027 half smile, 028 at rail, 029 writing |

## Pip

- **Character.** Pip is an 18-month-old, 5 kg male cat. He has a compact young adult build. His head nestles into his ruff, the haunches are round and his visible forelegs are short when sitting. He often plays Caliper’s supervisor. For dry humour, give Pip an ordinary feline reason to interrupt and let Caliper’s reaction finish the joke. Pip settles across Caliper’s forearm. Caliper reads around him, holding the iPad at an awkward angle with his free hand and its lower edge braced on his lap. Keep Pip feline and let the joke land on Caliper. A quiet sleeping scene can stay quiet.
- **Shape.** The cap comes down each side of a white blaze that widens into the muzzle and pointed bib. Keep the white forelegs, compact paws and shaded saddle. Two sharp turns define each cheek. The plume tail is a broad solid charcoal curl with a split tip. Describe its lit edge sparingly. Use clean silhouettes to show the long coat. Reject naturalistic fur, sculpted muscles, rows of whiskers or fabric-like checks.
- **Face.** Use `shared-look.png` for the open eyes and `pip-on-bag.png` for sleep. The eye is a stepped arc over a dark oval with one small white catchlight. In sleep, two short curved marks. Keep the tiny triangle nose, small fork of the mouth and a pair of short cheek marks. A slight head tilt or one ear turning conveys curiosity.
- **Scale.** Compare objects at the same distance. In a full study view, use the desk leg and Caliper’s sneaker to establish the floor. A seated Pip reaches about chair-seat height. Compare his paw-to-ear height with the short side of the 27-inch display, excluding the stand. This is a drawing guide. Weight and age alone do not determine height. Adjust for stance, camera angle and depth. Keep a dark gap behind his ears so he reads at thumbnail size.
- **Input.** Use one full silhouette with `--pip` and optionally one expression from the original PDF. For close faces, the expression alone can suffice. Match the user’s originals first. The two generated sheets in `pip_cat/references/pip-poses/` provide supplemental poses. Choose the individual PNG through the helper to keep a single cat in the scene. The original PDF views remain available.

| Purpose | View names |
| --- | --- |
| Seated and alert | `sit-front` faces the visitor, `sit-angled` turns toward Caliper, `paws-forward` lies low with head raised |
| Movement and rest | `step` walks with one paw lifted, `stretch` presses both front paws down, `curled` sleeps with muzzle resting on paws |
| Turnaround | `front` seated, `quarter`, `profile`, `rear-quarter`, `back` |
| Body language | `stride`, `look-back` with a raised paw, `waiting` seated and looking up, `asleep` curled |
| Expression | `neutral`, `tilt`, `listening`, `focus`, `blink`, `chirp` |

## Posing outside the reference set

Describe one action and its supports. Use a visually similar contact from another drawing even if the location changes. The two figures in `shared-look.png` show the scale of the faces, `after-hours.png` shows the pair from a distance and `pip-on-shoes.png` shows foreshortening and contact with shoes. Preserve scale at the selected depth.

- **Stretch.** Two hind paws on the floor, pelvis over the feet, spine inclining to the ledge. Set both forepaws side by side on the same visible top plane. The sill edge continues under them. Check for a strip of air under either paw.
- **Carrying.** Trace a continuous back from head through ruff, shoulders and hips to tail. Show enough of the torso to explain the weight. Set the chest and rump on the supporting forearms. Trace wrists back to elbows. Distinguish fingers from toes where they overlap.
- **Walking or kneeling.** Identify which leg bears weight. Bend joints toward the action. Ground a planted sole or knee on the same plane as its contact shadow. A raised limb needs plausible balance.
- **Review.** Count limbs, including occluded ones. A seated Pip's front paws meet, with two tiny ticks for toes. Check lens transparency, ear orientation, white blaze and the paw-to-surface boundary at full resolution. If a pose keeps drifting, use the closest face and pose in separate inputs with explicit roles. Let the silhouette and negative space carry the action.
