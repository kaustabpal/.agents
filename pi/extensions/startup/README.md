# Startup panel header

Replaces pi's startup header with a static robot-terminal info panel, drawn instantly at session start with no animation:

```
┏━  PI  v1.11.0 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ 23:04 IST ━┓
│
│   HOST
│       macOS 27.3 arm64
│       10 cores · load 1.62 1.41 1.24 · up 3d 4h
│
│   SYS
│       mem 6.1 GB free of 16.0 GB
│       disk 47 GB free of 228 GB
│
│   GIT
│       main ↑2 ↓1
│       1 staged · 3 modified · 2 untracked
│       564945f Pin the shared Eko core revision 75m ago
│
┗━ ready  ▸ ~/Developer/eko · node·pnpm · 18 entries ━━━━━━━━━━━━━┛
```

Sections are sub-headings aligned under the `PI` heading; their details indent one level further. A bare `│` rail line separates the banner, each section, and the bottom line.

## Sections

| Section | Lines | Source |
|---------|-------|--------|
| HOST | OS + arch; cores, load, uptime | `sw_vers` / `uname`, `os.arch`, `os.cpus`, `os.loadavg`, `os.uptime` |
| SYS | memory; disk | macOS `vm_stat` (free + inactive + speculative pages), `os.totalmem`, `fs.statfsSync(cwd)` |
| GIT | branch + ahead/behind; staged/modified/untracked (or `clean`); last commit | `git status --porcelain=v1 -b`, `git log -1` |
| bottom line | cwd (home-relative), stack, entry count | cwd, stack markers (`package.json`, `pnpm-lock.yaml`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `Package.swift`, …), top-level entry count |

## Behaviour

- Static; no animation.
- The panel hides below 24 columns; the clock drops below 46 columns.
- Content wider than the terminal is cut with `…`.
