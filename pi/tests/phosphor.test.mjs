import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const json = path => JSON.parse(readFileSync(new URL("../" + path, import.meta.url)));
const { colors, vars } = json("themes/phosphor.json");
const footer = json("configs/footer.json");
const output = json("configs/styled-outputs.json");
const spinner = json("configs/spinners.json");

test("Phosphor resolves all colors and the context meter uses three crayon bands", () => {
  for (const key of Object.values(colors)) assert.ok(vars[key] || /^#[\da-f]{6}$/i.test(key), key);
  const { bands, barWidth } = footer.segmentOptions.contextBar;
  const cells = Array.from({ length: barWidth }, (_, i) =>
    bands.findLast(b => b.from <= i * 100 / barWidth).color);
  assert.deepEqual(cells, ["#659BFF", "#FFDA58", "#FF6268"].flatMap(color => Array(4).fill(color)));
  for (const band of bands) assert.notEqual(band.color, band.unfilledColor);
});

test("the status line and tool markers reference valid theme tokens", () => {
  const { separatorIcon, ...tokens } = spinner.themeTokens;
  const { prefix, ...thinking } = output.thinkingMessage;
  for (const key of [...Object.values(tokens), ...Object.values(footer.colors),
    output.assistantMessage.color, ...Object.values(thinking), output.tools.toolSpinnerPrefix.color,
    output.tools.toolBranch.color, ...Object.values(output.tools.general)]) {
    assert.ok(Object.hasOwn(colors, key), key);
  }
  assert.notEqual(output.assistantMessage.prefix, prefix);
});
