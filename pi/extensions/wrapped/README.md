# Pi Wrapped

Run `/wrapped` for your cyberpunk trading card with a unique abstract print. Press **Space** for a SWOT review of how you collaborate with Pi. **S** saves the current side as a 1080 × 1500 PNG in Downloads. Front and back carry the same edition ID.

## Install

Run `pi install .` from this directory and then `/reload` in Pi. For a one-off preview use `pi -e ./index.ts`. If your configuration already loads Wrapped, just reload. This package registers one command and leaves the startup header alone.

## Reading your card

Each percentage is the share of sessions with at least one matching prompt, among sessions with readable excerpts. A session counts once per attribute. The percentages can overlap. They describe observed communication habits and do not grade your skills.

- **Curiosity** looks for questions about how or why, comparisons and requests for explanations.
- **Precision** looks for explicit limits, exclusions and instructions to preserve something.
- **Articulation** looks for stated goals, reasons, examples and analogies.
- **Iteration** looks for follow-up requests to change a result.

The interaction type combines these signals. For example, The Experimenter tends to ask questions and request changes in the same sessions. The SWOT side uses counts and timing of instructions to suggest a strength, a possible weakness, an opportunity and a risk. Press **E** on that side to inspect counts and private examples. **↑ / ↓** scroll, **P** pauses, **C** copies the front as text and **Esc** closes.

These are English-language heuristics. Excerpts cover the first paragraph up to 240 characters. Filters skip code, obvious credentials and some pasted material. A missing cue can mean the wording or excerpt was insufficient. Profiles with fewer than three readable sessions show a provisional result.

## How the print works

- `/wrapped` draws the print locally from your session history. Curiosity controls the spread of the filaments, Precision their alignment, Articulation the color contrast and Iteration the repeated echoes.
- `/wrapped --hybrid` or `--ai` asks your active Pi model to name the print and interpret those percentages as four art scores from 0 to 100. The model receives session, prompt and day counts, level, interaction type and behavioral percentages. Excerpts, topics, paths, project names and session titles stay local. Provider fees and data policies may apply.
- Press **E** on the front to compare the measured percentages with the art scores. **A** saves the standalone 1008 × 528 print in Downloads. **R** requests a new interpretation in hybrid mode. Designs are cached under the agent directory in `tmp/wrapped-designs`. Use `--fresh` to rescan files and bypass the design cache.

Both modes use the same deterministic local renderer. The model can change the art direction and title only. The measured percentages and SWOT come from your sessions.

Level is the square root of prompt count rounded up, capped at 99. Streaks of 3, 7 and 21 days unlock Rare, Epic and Legendary badges. Timestamps, word counts and tool-call counts seed the artwork.

## Scope and privacy

The default is the current calendar year in local time. Use `/wrapped 2025` or `/wrapped all` to change it. Wrapped reads local Pi JSONL files and respects `PI_CODING_AGENT_DIR` and `PI_CODING_AGENT_SESSION_DIR`. Scanned session metadata and scrubbed prompt excerpts (with credentials, paths, URLs and code blocks stripped) are cached locally in `tmp/wrapped-cache.json` (`0600`) keyed by file `mtime` and `size` so repeat runs and downstream model calls skip re-scanning JSONL logs. Use `--fresh` to rebuild the cache. **E** may show sensitive excerpts in the terminal. PNG export never includes these excerpts, even in evidence mode.

The older review, museum, iceberg and letter are available separately through `--extras` on keys **3–6**. Those views can include project topics and prompt excerpts.
