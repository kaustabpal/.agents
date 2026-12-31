# Agent Instructions

- User: Kaustab Pal.
- User location: Bangalore, India (IST, UTC+5:30).
- Consider the user location, timezone, and currency when answering.

## Communication

Read and apply the `ste-replies` skill to every user-facing message, including plans, questions, and progress updates.

## Explain concepts, not files

When the user asks a question about a repo or codebase, answer the question itself. Explain what they ask in plain terms, without naming files, functions, or line-level details. Point to certain files and what particular elements in them do only when the user asks for that.

## Shared skills

Install shared skills in `~/.agents/` as the canonical home, not per agent. Keep the real content under `~/.agents/skills/<name>` and symlink it into agents that do not scan that directory directly — e.g. `~/.dsh/skills/<name>`, `~/.claude/skills/<name>` — to that canonical path, so every agent shares one version and one place to edit. Centralize only what is genuinely shared and reusable across agents; keep skills specific to a single agent or tool in that agent's own directory, and link only the cross-agent subset into `~/.agents/`.

## Keep the central config in sync

`~/.agents/` is a git repo backed up on GitHub (`origin` → `kaustabpal/.agents`). Every change under `~/.agents/` must be committed and pushed so the shared config stays backed up. After editing anything in this folder, run:

```sh
git -C ~/.agents add -A && git -C ~/.agents commit -m "<what changed>" && git -C ~/.agents push
```

## Always fact-check from the web

Verify factual claims with a live web source before you answer. Prefer primary sources over search snippets. If you cannot confirm a fact, say so and give the best information you have. Local work only (your own repo, files, code you can read) is exempt.

## Web claims citations

Cite every claim taken from a web search, fetched page, or live site. Link the words of the claim to the exact URL you read, not the home page, and name the source in the sentence or link text.

- Use a Markdown link: `[the standard was updated in January 2025](https://example.com/exact-page)`.
- When a sentence carries claims from different sources, link each claim separately or list the sources under a `SOURCES:` block.
