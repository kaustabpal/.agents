# auto-session-name

Let the model name each Pi session from the conversation, the same way omp
names Rex sessions.

The extension registers a `name_session` tool and instructs the model (in the
system prompt's Guidelines section) to call it once, early, with a short
hyphenated label of the task — e.g. `fix-login-redirect` or `rename-rex-tabs`.
Pi then reports the name over the Program Status Protocol (OSC 7501), and the
Rex listener `~/.config/rex/pi-name-tabs.lua` copies it onto the tab label.

The name comes from the model reading the conversation, not from the directory
or git branch, so a `project:branch` label never appears and a session that is
just chat stays unnamed.

## Config

None — the model derives the label from the task.
