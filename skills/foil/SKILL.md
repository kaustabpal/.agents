---
name: foil
description: Pull a Foil trading card from Codex or Antigravity history or change its finish on explicit request.
---

Use the installed `foil` CLI. Never inspect raw session logs or publish the exported files. If Foil is missing, explain the CLI installation step.

## Finish selection

Generate a card immediately with its default finish unless the user names a finish. Map natural names to `foil --list-finishes` values. Pass `--finish NAME` on the render command. If asked to compare, substitute `--preview-finishes` for video, show the returned labeled PNG and ask which finish to apply.

On a follow-up, reuse the eight-character edition ID printed by the previous command. Run `foil --edition ID --finish NAME` or `foil --edition ID --preview-finishes` directly. Do not rescan or rewrite the profile. If unsure which card, ask for its ID. Use `--reroll` only for an explicit new artwork request. Default to video. Pass `--format png` or `--format both` when requested.

## New card

This skill is shared between Codex and Antigravity. Use `--agent antigravity` inside Antigravity and `--agent codex` inside Codex. If the host is ambiguous, ask which history to use. The example below uses Codex. Substitute the selected agent on both commands.

Run `foil --agent codex --summary`. Substitute `--all` for the agent flag only on an explicit combined request. Pass any requested `--year YYYY` on both commands. If there are no prompts, report that without trying other histories.

Use the aggregate traits to write an original engineering archetype (up to 32 characters) and a specific second-person profile (up to 220 characters). Avoid project names, identifiers and quotes. Leave the art direction to the seeded renderer unless the user asks for a specific motif or palette. Pass the design via a quoted heredoc, replacing the example.

```sh
foil --agent codex --design <<'JSON'
{"archetype":"Systems Architect","description":"You set precise boundaries before you build."}
JSON
```

Return the archetype, edition ID, finish and links to the exported files. Mention that the user can ask to see all finishes or change one by name. Mention GIF fallback when applicable.
