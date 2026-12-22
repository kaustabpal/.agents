# Pi automatic session names

The first substantive request gets a short local title. Greetings and brief
acknowledgements are skipped. Pi and Rex continue to use the same session name.

After Pi finishes and stays idle for 2.5 seconds, the extension can refine the
title on Spark. A second automatic request is reserved for a likely change of
task. Starting more work cancels a pending request. Existing named sessions
without an ownership record and manual renames are left alone.

Use `/retitle` while idle to request a new title for this session, including
an old or manually named session. This explicitly permits renaming and costs
one additional request. Use Pi's manual naming command to pin a title again.

## Budget and privacy

- At most two automatic attempts per session, including failed requests.
  The count and automatic title are stored as Pi custom metadata.
- Only the active `spark-ds41f` provider receives naming requests. Other models
  use the local fallback. No additional service or embedding model is required.
- Each request includes a fixed instruction and up to 720 bytes of JSON with
  the project basename, current title, excerpts from up to two user requests
  and the latest relevant final answer. Tool results and thinking blocks are
  excluded. Prose excerpts can still contain sensitive text.
- Reasoning is disabled, output is capped at 24 tokens, retries are disabled,
  and the client cancels after 10 seconds. Failures leave the title in place.

Run `node --test tests/auto-session-name.test.mjs` from the Pi package root
with Node 24. The tests use a mock model and clock.
