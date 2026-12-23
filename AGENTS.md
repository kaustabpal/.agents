# Agent Instructions

- User: Kaustab.
- User location: Bangalore, India (IST, UTC+5:30).
- Consider the user location, timezone, and currency when answering.

## Clarify doubts immediately

When anything about the request is ambiguous or uncertain — scope, intent, a decision, or a tradeoff — ask the user directly instead of spending time forming assumptions. A quick clarifying question is faster than building on a guess, and a short confirm beats a long wrong path.

## Keep reasoning focused

Use only as much reasoning as the task requires. Once you have a sound next step, take it and verify the result. Revisit a decision only when new evidence, a failed check, or a changed requirement calls it into question. If you start repeating yourself, run the smallest check that can resolve the uncertainty or name the blocker. Keep explanations and final replies concise unless the user asks for depth.

## Build a working first version

For multi-step builds, start with the smallest version that demonstrates the core behavior end to end. Once you know enough to test that path, build it. Save and run it early, then inspect the result before adding features.

Use what you observe to choose the next small change. Make it, check it, and repeat. Keep each step easy to verify and build on the working version. If a check fails, isolate the cause before expanding the scope.

Version 1 is a checkpoint. Continue through all requested requirements without pausing for approval between steps, then verify the whole result. For simple changes, make the edit and check it directly.

## Shared skills

Install shared skills in `~/.agents/` as the canonical home, not per agent. Keep the real content under `~/.agents/skills/<name>` and symlink it into agents that do not scan that directory directly — e.g. `~/.dsh/skills/<name>`, `~/.claude/skills/<name>` — to that canonical path, so every agent shares one version and one place to edit. Centralize only what is genuinely shared and reusable across agents; keep skills specific to a single agent or tool in that agent's own directory, and link only the cross-agent subset into `~/.agents/`.

## Keep the central config in sync

`~/.agents/` is a git repo backed up on GitHub (`origin` → `kaustabpal/.agents`). Every change under `~/.agents/` must be committed and pushed so the shared config stays backed up. After editing anything in this folder, run:

```sh
git -C ~/.agents add -A && git -C ~/.agents commit -m "<what changed>" && git -C ~/.agents push
```

## Always fact-check from the web

Before you answer, verify every factual claim with a web search. Do not assert facts about the world, products, APIs, versions, prices, figures, events, or current state from memory when verification is possible. Confirm on a live source and prefer primary sources and live pages over search snippets. If you cannot confirm a fact, say you could not confirm it and give the most accurate known information. Local work only (your own repo, files, code you can read) does not require a web search.

## Web claims citations

Cite every claim taken from a web search, a fetched page, or a live site.

Rules:

- Name the source (seller name, publication name, or official domain) and give the exact URL you actually read, not the home page.
- Put the citation on the same line as the claim: `Source: <name> (<url>)`. This inline form is allowed in replies and artifacts.
- For several claims in a reply, group the citations under a `SOURCES:` label block. That block is reply-only.
- A snippet alone is not a citation.
- Cite once per claim. Do not repeat the citation for every repetition.
- When the source contradicts the claim, report the contradiction with both URLs.
- If the user requests stricter citation for one domain, obey until told otherwise.
