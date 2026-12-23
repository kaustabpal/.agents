# Startup panel header

Replaces pi's startup header with a robot-terminal startup panel. At session start the panel types on over about 2.2 s with a spinner and block cursor on the active row, then settles:

```
┏━  PI  v1.11.0 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ 23:04 IST ━┓
│   [ok] HOST macOS 27.3 arm64 · 10 cores · load 1.62 1.41 1.24 · up 3d 4h
│
│   [ok] SYS  mem 6.1 GB free of 16.0 GB · disk 47 GB free of 228 GB
│
│   [ok] GIT  main ↑2 ↓1 · 1 staged · 3 modified · 2 untracked · 564945f Pin the shared… 75m ago
┗━ ready  ▸ ~/Developer/eko · node·pnpm · 18 entries ━━━━━━━━━━━━━━━━┛
```

Every stats row is indented to start under the `PI` heading. Rows are separated by a bare rail line.

## Rows

| Row | Source |
|-----|--------|
| HOST | `sw_vers` / `uname`, `os.arch`, `os.cpus`, `os.loadavg`, `os.uptime` |
| SYS | macOS `vm_stat` (free + inactive + speculative pages), `os.totalmem`, `fs.statfsSync(cwd)` |
| GIT | `git status --porcelain=v1 -b`, `git log -1` — branch, ahead/behind, staged/modified/untracked, last commit |
| bottom line | current working directory (home-relative), detected stack (`package.json`, `pnpm-lock.yaml`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `Package.swift`, …), top-level entry count |

## Behaviour

- The type-on takes about 2.2 s (`TYPE_ON_MS` in `index.ts`); after that the panel is static.
- The panel hides below 24 columns. At narrow widths the top clock drops; below 60 columns the animation is skipped and the panel renders statically.
- Content wider than the terminal is cut with `…`.
