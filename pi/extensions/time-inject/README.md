# time-inject

Stamp every user message with the **real current time**, so the model always
sees an accurate "now". A port of
[`zhuxixi/pi-time-inject`](https://github.com/zhuxixi/pi-time-inject) (MIT) —
needed because third-party models like GLM/DeepSeek have no built-in clock,
and a missing date can cause wrong relative-time reasoning (in the original, a
calver week miscalculation).

```text
[Message submitted 2026-08-25 Tuesday 08:32:44 GMT+5:30 — latest is current time]
```

## Features

- **Per-message stamps, never a global "now"**: each user message's stamp is
  derived from its own creation `timestamp` (epoch ms), so a message carries
  the identical stamp on every request — within a tool loop, across turns,
  across restarts, and for unbounded history. Deterministic and stateless: no
  mutable state, no concurrency issues.
- **Prefix-cache friendly**: the stamp is appended to the END of user messages,
  never to the system prompt. DeepSeek-style context caches match requests
  byte-for-byte from token 0 — a per-turn stamp in the system prompt would
  break the match and re-bill the ENTIRE history at full price every turn. With
  user-message appends, the changing part sits at the very end of the sequence
  and the system prompt + history stay cache-hit.
- **Session stays clean**: the `context` event transforms are request-time only
  — the session file, `/undo`, exports and other extensions never see the
  stamp.
- **No input-transform pollution**: the stamp is applied in `context`, not the
  `input` event, so it does not leak into other extensions' prompt capture.
- **Fail-open**: any failure logs rate-limited (max one line per 5 minutes per
  channel) and returns the original messages untouched. Never throws, never
  blocks the agent loop. A single malformed message isolates itself — it skips
  only itself, the rest still get stamps.

## Config

Optional. With no config the defaults apply (English wording, user-message
injection only).

Copy `time-inject.example.json` to `~/.pi/agent/configs/time-inject.json`
(or drop it at `~/.agents/pi/configs/time-inject.json` and re-run
`bash ~/.agents/pi/setup.sh`):

```json
{
  "language": "en",
  "injectSystemPrompt": false
}
```

| Field | Type | Default | Effect |
|---|---|---|---|
| `language` | `"en"` or `"zh"` | `"en"` | `"en"` English wording; `"zh"` the original Chinese wording (kept verbatim so switching never silently changes the cache prefix). |
| `injectSystemPrompt` | `boolean` | `false` | When `true`, also pin a fresh "current time" line into the **system prompt** via `before_agent_start`. **Off by default** — it changes every turn and breaks prefix caches (re-bills the whole history at full price). Enable only if you accept that cost. |

## How It Works

1. On the `context` event (fires before every LLM call with a
   structured-clone'd messages array), the extension walks the user messages
   and appends a stamp line to each.
2. The stamp wording is position-neutral and byte-identical for every message,
   so a message's stamp never changes as it ages from latest to history (that
   would break the cache prefix at that message).
3. The timezone abbreviation comes from `Intl.DateTimeFormat` (may render as
   `GMT+5:30` rather than a named zone) — equally unambiguous to the model, and
   avoids forking a `date` subprocess per prompt.
4. Failures are rate-limited-logged per channel (error vs skip) and never
   thrown. The skip channel reports `[time-inject] stamped X/Y user messages`
   when any user message is skipped.

## Development

```sh
# Type-check only (pi resolves the @earendil-works import at load time, so a
# local 'Cannot find module' note from an LSP is expected here).
npx tsc --noEmit
```

After editing, run `/reload` inside pi to hot-reload the extension.

## Troubleshooting

- **No stamps appear**: make sure `time-inject` is listed in `pi config` (it is
  part of the `@caliper/pi` local package). After a change you must `/reload`
  (or restart) pi.
- **Some messages lack stamps**: a message with a non-number timestamp or an
  unknown content shape skips only itself — check stderr for a rate-limited
  `[time-inject] stamped X/Y user messages` line.
- **Stamp timezone looks wrong**: the abbreviation comes from the system
  locale's `Intl` data; the epoch itself is the message's own creation time,
  which is what matters for correctness.

## License

MIT (port of [`zhuxixi/pi-time-inject`](https://github.com/zhuxixi/pi-time-inject)).
