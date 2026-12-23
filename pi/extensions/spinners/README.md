# Working indicator

**Orbital Lattice** cycles three highlights through four hexagons each. The outer highlights move right and the middle one moves left. Each group takes its bright and dim colors from the footer context bar, falling back to the active theme. One orbit takes 45 frames, about 2.9 seconds.

Pi plays frames at 65 ms per frame. The label follows stream events. **Working** appears before the first event, **Thinking** during reasoning, **Preparing tool** while the model generates arguments, **Running tools** during execution, and **Writing** during answer text.

The Caliper editor shows elapsed time across turns underneath. The approximate output count covers visible text in the current turn, estimated at four characters per token. The standard embedded editor may display only the first line.

## Configuration

Set `"animation": "pulse"` in `~/.pi/agent/configs/spinners.json` to use the nine-block sweep instead. The default is `"orbital"`.

The existing `~/.pi/agent/configs/spinners.json` keys still work. See [spinners.example.json](spinners.example.json). The `verb` token colors the phase label. The other tokens style the separator and time. Use `/reload` while idle to pick up changes.

## Checks

From the Pi package directory, run `node --test tests/spinners.test.mjs`.
