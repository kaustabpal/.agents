# Startup panel header

Replaces pi's startup header with a static robot-terminal info panel, drawn instantly at session start with no animation:

```
┏━  PI  v1.11.0 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ 23:04 IST ━┓
│
│   [ok] HOST macOS 27.3 arm64 │ 10 cores │ load 1.62 1.41 1.24 │ up 3d 4h
│
│   [ok] SYS  mem 6.1 GB free of 16.0 GB │ disk 47 GB free of 228 GB
│
│   [ok] GIT  main ↑2 ↓1 │ 1 staged │ 3 modified │ 2 untracked │ branches main*  feature/x  dev  old  +1
│
┗━ ready  ▸ ~/Developer/eko ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛
```

Each stats row is indented so `[ok]` starts under the `PI` heading. A bare `│` rail line separates the banner, each row, and the bottom line.

## Rows

| Row | Source |
|-----|--------|
| HOST | `sw_vers` / `uname`, `os.arch`, `os.cpus`, `os.loadavg`, `os.uptime` |
| SYS | macOS `vm_stat` (free + inactive + speculative pages), `os.totalmem`, `fs.statfsSync(cwd)` |
| GIT | `git status --porcelain=v1 -b`, `git branch --sort=-committerdate` — current branch, ahead/behind, staged/modified/untracked, and up to 4 most recent branches that fit (`*` marks the current one, `+N` counts the rest) |
| bottom line | cwd (home-relative) |

## Behaviour

- Static; no animation. Fields are separated by `│` in the warning color.
- The panel hides below 24 columns; the clock drops below 46 columns.
- Content wider than the terminal is cut with `…`.
