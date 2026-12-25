# Pi automatic session names

Port of oh-my-pi's session title generator (`can1357/oh-my-pi`:
`packages/coding-agent/src/utils/title-generator.ts`, `title-card.ts`,
`tiny/text.ts`, `tiny/message-preproc.ts`, and its title prompts).

## Behavior

- **First substantive request**: greetings, acknowledgements, filler, and
  attachment-only messages defer titling. The first real operator message arms
  the title request.
- **Fork (default)**: once the assistant reply starts, a side request over the
  conversation (system prompt, history, and oh-my-pi's `title-fork.md` prompt),
  using the session model and its thinking level, asks for a card title:
  `<emoji> <CODE>: <3-6 word imperative title>` (for example
  `🧪 RETRY: Fix retry queue dropping jobs`).
- **Fallback**: if the fork declines or fails, oh-my-pi's `title-system.md`
  title model runs on the user's message (prompt-example copies, sentinels,
  and overlong replies are rejected). Plain titles get a card from
  `title-card.md`.
- **Deferred titles**: when the first message is low-signal or attachment-only,
  the title is generated from a `<chat>` transcript once the assistant reply
  reaches 40 words, anchored by the opening and latest user requests.
- **Casing reconciliation** keeps the user's own casing for names and acronyms
  (`CNPG`, `TinyVMM`, `iOS`) and fixes model casing artifacts.
- **Idle re-evaluation**: when the recap extension's 4-minute idle timer fires
  it emits `recap:idle`; the title extension then re-checks an auto-owned title
  against the current title, the opening request, and the recap's recent 8-turn
  window. One model call answers `<title/>` to keep the title or returns a new
  card title; an unchanged window is skipped and manual titles are untouched.
- **Manual names win**: a `/name` rename cancels any in-flight title request and
  is never overwritten. The generated title is stored in session metadata so it
  can be refreshed on request.
- **`/retitle`**: regenerate the title from recent conversation, including for a
  manually named session; an existing card (emoji + code) is kept.

Oh-my-pi's `title.icons` style is fixed to `emoji` here: its default
`nf+emoji` needs a 248 KB Nerd Fonts glyph catalog that is not bundled. The
judge-based drift refresh (`title.refreshAfterPrompts`, off by default in
oh-my-pi) and todo-replan refresh are not replicated.

## Budget and privacy

- The fork runs on the active session model (one extra request per title, with
  `disableContinuation` and the session's cache identity). Fallback and card
  requests use the same model with reasoning off, temperature 0, a 1024-token
  cap, and a 10-second abort timeout; the fork aborts after 15 seconds.
- Conversation text, including tool calls/results in the fork context, is sent
  to the configured model provider.
- Automatic titling runs in interactive and RPC modes only, and can be disabled
  with `PI_NO_TITLE=1`.

## Tests

```sh
node --test tests/auto-session-name.test.mjs
```
