# Working indicator

The optional `"animation": "harmonics"` setting draws a continuous, single-row waveform during thinking on terminals where Pi detects Kitty graphics. It uses Orbital Lattice for other phases and for text-only terminals.

**Orbital Lattice** cycles three highlights through four hexagons each. The outer highlights move right and the middle one moves left. The three highlights use the theme’s accent, warning and error colors independently of the context meter. Rex uses its bundled Nerd Font hexagons. Other terminals use the standard Unicode pair. One highlight jumps every 240 ms without fading. A full orbit takes 12 steps, about 2.9 seconds.

The label follows stream events. **Working** appears before the first event, **Thinking** during reasoning, **Preparing tool** while the model generates arguments, **Running tools** during execution, and **Writing** during answer text.

The editor shows the phase, elapsed time across turns and output estimate on a single line. The approximate output count covers visible text in the current turn, estimated at four characters per token.

## Configuration

Set `"animation": "pulse"` in `~/.pi/agent/configs/spinners.json` to use the nine-block sweep instead. The default is `"orbital"`.

The existing `~/.pi/agent/configs/spinners.json` keys still work. See [spinners.example.json](spinners.example.json). The `verb` token colors the phase label. The other tokens style the separator and time. Use `/reload` while idle to pick up changes.

## Checks

From the Pi package directory, run `node --test tests/spinners.test.mjs`.
