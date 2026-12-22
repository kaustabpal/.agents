# Agent Configuration (`~/.agents`)

Single source of truth for this machine's multi-agent setup. One canonical
`AGENTS.md` and one shared `skills/` library, read by each agent so they
all see the same instructions and skills. Backed up on GitHub
(`kaustabpal/.agents`).

## What's here

| Path | Purpose |
|---|---|
| `AGENTS.md` | The canonical agent instructions — identity, clarify-doubts, shared-skill rules, fact-checking, and citation rules. |
| `skills/` | Canonical sources for shared Agent Skills. |
| `pi/` | Self-contained Pi config: extensions + prompts + configs forked from @adrianapan/pikit. Loaded by Pi as a local package source; `pi/setup.sh` re-wires it on a fresh machine. |
| `.gitignore` | Ignores `.DS_Store`, `**/node_modules/`, `.ruff_cache`. |
| `README.md` | This overview. |

## How each agent sees it

Agents read `AGENTS.md` through symlinks to this folder, and read skills
directly from `~/.agents/skills/` where the harness supports that (dsh and
Claude Code use per-agent symlinks), so there is exactly one copy to edit:

| Agent | Instructions | Skills |
|---|---|---|
| omp | `~/.omp/agent/AGENTS.md` → link | scans `~/.agents/skills/` |
| pi | `~/.pi/agent/AGENTS.md` → link | scans `~/.agents/skills/` |
| DeepSeek Harness (dsh) | `~/.dsh/AGENTS.md` → link | `~/.dsh/skills/<name>` → link |
| Grok Build | `~/.grok/AGENTS.md` → link | scans `~/.agents/skills/` |
| goose | reads `~/.agents/AGENTS.md` natively | scans `~/.agents/skills/` (also `~/.agents/recipes/`, `~/.agents/agents/`) |
| Claude Code | — | `~/.claude/skills/<name>` → link |

dsh and this setup treat `~/.agents/` and `~/.dsh/skills` as **read-only ranked
skill sources** (verified from the DeepSeek Harness bundle), so symlinks are
transparent to them and are never rewritten by the harness.

## Adding a shared skill

Only centralize skills that are genuinely shared across agents; keep
one-agent/tool-specific ones in that agent's own directory.

```sh
# 1. Put the real skill content in the canonical home.
mkdir -p ~/.agents/skills/<name>
#   ...copy/extract it there (SKILL.md + references/...)

# 2. Symlink it into each agent that should see it.
ln -sfn ~/.agents/skills/<name> ~/.dsh/skills/<name>
ln -sfn ~/.agents/skills/<name> ~/.claude/skills/<name>
# omp and pi scan ~/.agents/skills/ directly, so no link needed there.
```

- Never copy a skill per agent — keep the canonical copy here and link it.
- Never install **every** skill here; link only the cross-agent subset.

## Keep it in sync (commit + push)

Every change must be committed and pushed so the shared config stays backed up:

```sh
git -C ~/.agents add -A
git -C ~/.agents commit -m "describe the change"
git -C ~/.agents push
```

Remote: fetch `https://github.com/kaustabpal/.agents.git`, push
`git@github.com:kaustabpal/.agents.git` (SSH). Branch is `main`.

## Fresh-clone bootstrap

```sh
git clone git@github.com:kaustabpal/.agents.git ~/.agents
bash ~/.agents/pi/setup.sh
```

See [`pi/README.md`](pi/README.md) for the Pi package details. Each harness
still exposes `AGENTS.md` through its own symlink and sees shared skills
from `~/.agents/skills/`; the Pi package is wired by `pi/setup.sh`.

## Caveats

- `skills/modsearch` and `skills/terminal-browser` are symlinks to absolute
  paths on this machine, so they won't resolve on a fresh clone until those
  targets exist.
- Never rewrite a symlinked path in place (e.g. `sed -i` on
  `~/.dsh/AGENTS.md`) — that replaces the link with a real file and forks it.
  Edit `~/.agents/AGENTS.md` instead.

## Verify

```sh
diff <(cat ~/.omp/agent/AGENTS.md) ~/.agents/AGENTS.md   # also pi, dsh, grok → empty
find ~/.agents ~/.dsh/skills ~/.claude/skills -type l ! -exec test -e {} \; -print  # prints nothing
git -C ~/.agents status -sb                                # ## main...origin/main
```
