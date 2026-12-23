# Working indicator

A light sweeps across nine `▋` cells using the context bar's bright and dim band colors from `~/.pi/agent/configs/footer.json`. Without bands it uses the active theme. The position shows activity and has no percentage meaning.

Pi plays the 36 frames at 65 ms per frame. The label follows stream events. **Working** appears before the first event, **Thinking** during reasoning, **Preparing tool** while the model generates arguments, **Running tools** during execution, and **Writing** during answer text.

The Caliper editor shows elapsed time across turns underneath. The approximate output count covers visible text in the current turn, estimated at four characters per token. The standard embedded editor may display only the first line.

## Configuration

The existing `~/.pi/agent/configs/spinners.json` keys still work. See [spinners.example.json](spinners.example.json). The `verb` token colors the phase label. The other tokens style the separator and time. Use `/reload` while idle to pick up changes.

## Checks

From the Pi package directory, run `node --test tests/spinners.test.mjs`.
