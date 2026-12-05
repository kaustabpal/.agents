# auto-session-name

Name each Pi session from the conversation, omp-style.

On the first user message the extension makes a small dedicated LLM call to the
configured provider (the same `title-generator` idea omp uses) to produce a
short hyphenated label of the task — e.g. `fix-login-redirect`,
`rename-rex-tabs` — and sets it as the session name.

On later substantive user messages it asks the model to compare the current
session title with the latest message and decide: same task (keep the title) or
task changed (emit a new label). So the tab renames as the work pivots, but it
does not churn on ordinary follow-ups ("yes", "ok", "continue").

Pi reports the name over the Program Status Protocol (OSC 7501), and the Rex
listener `~/.config/rex/pi-name-tabs.lua` copies it onto the tab label.

If the model call fails, the **first** message falls back to a slug of that
message, so a tab is never labelled `project:branch`. Later messages keep the
current title on failure.

## Config

None. It reads the default provider/model from `~/.pi/agent/models.json` +
`settings.json` and calls it as an OpenAI-compatible `/chat/completions`
endpoint (reasoning disabled for vLLM). Other provider APIs fall back to the
slug.
