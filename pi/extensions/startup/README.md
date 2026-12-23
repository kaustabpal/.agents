# Boot panel header

Replaces pi's startup header with a robot-terminal boot sequence. At session start the panel types on in about 700 ms with a spinner and block cursor on the active row, then settles:

```
┏━  PI  BOOT  v1.11.0 ━━━━━━━━━━━━━━━━━━━━━━━ 23:04 IST ━┓
│ [ok] HOST  macOS 27.3 arm64 · 10 cores · load 1.62 1.41 1.24 · up 3d 4h
│ [ok] SYS   mem 6.1 GB free of 16.0 GB · disk 47 GB free of 228 GB
│ [ok] GIT   main ↑2 ↓1 · 1 staged · 3 modified · 2 untracked · 564945f Pin the shared… 75m ago
│ [ok] WORK  ~/Developer/eko · node·pnpm · 18 entries
│ [ok] AGENT spark-ds41f/deepseek-v4.1-flash · think low
┗━ ready  ▸ / commands  ·  ! shell  ·  ctrl+p model  ·  shift+tab thinking ━┛
```

## Rows

| Row | Source |
|-----|--------|
| HOST | `sw_vers` / `uname`, `os.arch`, `os.cpus`, `os.loadavg`, `os.uptime` |
| SYS | macOS `vm_stat` (free + inactive + speculative pages), `os.totalmem`, `fs.statfsSync(cwd)` |
| GIT | `git status --porcelain=v1 -b`, `git log -1` — branch, ahead/behind, staged/modified/untracked, last commit |
| WORK | cwd (home-relative), stack marker (`package.json`, `pnpm-lock.yaml`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `Package.swift`, …), top-level entry count |
| AGENT | active model + provider, thinking level, boot clock in IST |

## Behaviour

- The panel hides below 24 columns. At 46 columns the top clock drops; below 60 columns the type-on animation is skipped and the panel renders statically.
- A row whose content was cut short is painted with a `…` ellipsis; the cursor block sits at the end of the partially typed active row.
- Chat and plan shortcuts appear in the bottom line only when their extensions loaded (`globalThis.__chatMode`, `globalThis.__planMode`).
- No counts of models/extensions/skills are shown any more; the old discovery logic was removed with this rewrite.
