# auto-session-name

Name each Pi session from the conversation, omp-style.

On the first user message the extension makes a small dedicated LLM call to the
configured provider (the same `title-generator` idea omp uses) to produce a
short hyphenated label of the task — e.g. `fix-login-redirect`,
`rename-rex-tabs` — and sets it as the session name. Pi then reports that name
over the Program Status Protocol (OSC 7501), and the Rex listener
`~/.config/rex/pi-name-tabs.lua` copies it onto the tab label.

If the model call fails (endpoint unreachable, non-OpenAI-compatible provider,
timeout), it falls back to a slug of the first user message, so a tab is never
labelled `project:branch` and always reflects the conversation.

## Config

None. It reads the default provider/model from `~/.pi/agent/models.json` +
`settings.json` and calls it as an OpenAI-compatible `/chat/completions`
endpoint. Other provider APIs fall back to the slug.
