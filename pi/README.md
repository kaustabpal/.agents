# @caliper/pi — Caliper Pi agent config

Self-contained Pi config for Kaustab's Pi coding agent. These extensions and
prompts were **forked from [`@adrianapan/pikit`](https://github.com/adrianapan/pikit)
(MIT)** and made independent of the upstream package, so `pikit` no longer has
to be installed.

## What's here

- **Extensions** (loaded as a Pi package): `styled-outputs`, `footer`,
  `artifacts`, `copy-block`, `chat-input`, `spinners`, `wrapped`, `wrapped-header`,
  `env-loader`, `auto-session-name`, `time-inject`, `image-gen`, `x-grok`,
  `reading-measure`.
- **Prompts**: `handoff.md`, `pickup.md`.
- **Configs**: `footer.json`, `spinners.json`, `styled-outputs.json`, `image-gen.json` (symlinked into
  `~/.pi/agent/configs/`).
- **`setup.sh`**: bootstrap for a fresh machine.

Each Caliper extension reads its user config from `~/.pi/agent/configs/<name>.json` and
its runtime dependencies from this package's `node_modules`, so it does not
depend on pikit at runtime. The `footer` extension gracefully no-ops the
segments for extensions that are not loaded (chat-mode, plan-mode, caveman).

## Phosphor

Orbital Lattice animates all working phases, including thinking.
Conversation symbols occupy three columns, including spacing, and hide below 24 columns.
The compact editor uses an orange left edge and three diagonal strokes. Shell, plan and chat modes appear in the top rule.
Phosphor uses the Contact palette of warm white, orange and muted violet on charcoal.
Hollow hexagons mark reasoning, filled hexagons mark replies, and chevrons mark input.
Successful tool calls use an amber `⬢` and failed calls use `✗`.
Muted guides group tool output and fenced reply code. Ordinary prose stays unruled.
Use Ctrl+O to expand codemode scripts, nested calls and fetch details. Errors remain visible.
Use `/reload` after an update. For a matching terminal background, the preview uses `#101011`.

## Dependencies

Runtime packages imported by the extensions live in `dependencies`:

```sh
npm install
```

The artifacts extension uses `diff2html`, `highlight.js` and `marked`. The
project .npmrc leaves Pi and typebox peer dependencies to the Pi loader.

## Hashline edits

`styled-outputs` loads `pi-hashline-edit` for read and edit and keeps Caliper's
terminal renderers. Avoid installing a second copy as a standalone Pi extension.
Setup links `hashline.json` to `~/.pi/agent/hashline.json` unless a config already
exists. Reads supply three-character anchors to the model. Search stays with
the existing tools, so read a file before making an anchored edit.

The default editor in `extensions/styled-outputs/edit.ts` keeps the pinned
Hashline engine and shortens its model instructions. It accepts a single
edit object as well as a batch. It refuses a changed batch if another
extension trims or rewrites it between dispatch and execution. For stale
references it can show up to six previously viewed lines after checking
the file against the latest session snapshot. It retries automatically only
when a bad hash comes with a complete, unique, matching line at the given
position. The retry goes through the same Hashline validation and writer.
Changed files, conflicting hints and unverified spans still require review.

Successful edits return a compact diff to the model. Copy `LINE#HASH` from
added (+) or context lines for follow-up edits. Removed (-) lines carry no
references. The preview favors separate changes and the edges of large edits,
with up to 24 source rows and 4 KiB before Hashline warnings. Read any omitted
range before editing it. The terminal keeps the full diff. If the adapter
cannot verify the preview, it preserves Hashline's original response.

Use `/reload` in an existing session. Run `CALIPER_EDIT=hashline pi` for the
original editor and prompts. Run `node --test tests/edit.test.mjs` for the
integration tests. They use the managed Pi installation. Set
`PI_TEST_MODULES` to the directory containing `@earendil-works` for a
different installation. Recheck these tests when updating Hashline since
the adapter imports its snapshot and reference helpers.

## Fresh-clone bootstrap

On a new machine (after installing Pi and cloning `~/.agents`):

```sh
git clone git@github.com:kaustabpal/.agents.git ~/.agents
bash ~/.agents/pi/setup.sh
```

`setup.sh` is idempotent and:

1. Installs the runtime npm deps into `pi/node_modules`.
2. Symlinks `pi/configs/*.json` into `~/.pi/agent/configs/` (the path the
   extensions read from). It will not overwrite an existing real config file.
3. Adds the local package source `/Users/<user>/.agents/pi` to
   `~/.pi/agent/settings.json` `packages` if it isn't already there.

Run `bash ~/.agents/pi/setup.sh --help` for flags (`--skip-npm` skips step 1).

## How Pi loads it

`.agents/pi` is a **local package source** in `~/.pi/agent/settings.json`. Its
`package.json` `pi` field lists the extensions and prompts to load. Pi reads the
manifest on startup; local packages are loaded in place and are never reinstalled
by Pi.

## Upstream

This is a fork. Configuration decisions for the extensions themselves (colors,
segments, council members, etc.) still follow the conventions documented in the
upstream project. Periodically diff against `@adrianapan/pikit` to pick up
upstream fixes.

## Copy a block

Run `/copy-block` and click a row or use ↑/↓ to preview the block.
Click **Expand** or press Space to hide the list and enlarge the preview.
Scroll over the preview or use Page Up/Down to read long blocks. Click
**Copy block** or press Enter to copy the full selection.
Esc cancels. The picker starts at the newest assistant reply containing blocks
on the current branch. Choose **Earlier replies…** to browse back.
Use `/copy-block 2` to copy the second block from the newest matching reply
immediately. Pi's built-in `/copy` still copies the whole reply.

The picker strips outer quote markers or code fences and supports indented
code, backtick and tilde fences, and nested blocks. A quote containing code
appears first as a whole quote, then as a separate code choice.
