import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const json = path => JSON.parse(readFileSync(new URL("../" + path, import.meta.url)));
const { colors, vars } = json("themes/phosphor.json");
const footer = json("configs/footer.json");
const output = json("configs/styled-outputs.json");
const spinner = json("configs/spinners.json");

test("Phosphor resolves all colors and the context meter uses hexagons with LED colors", () => {
  for (const key of Object.values(colors)) assert.ok(vars[key] || /^#[\da-f]{6}$/i.test(key), key);
  const { bands, barWidth, filledChar, unfilledChar } = footer.segmentOptions.contextBar;
  assert.equal(filledChar, "⬢");
  assert.equal(unfilledChar, "⬡");
  const cells = Array.from({ length: barWidth }, (_, i) =>
    bands.findLast(b => b.from <= i * 100 / barWidth).color);
  assert.deepEqual(cells, [...Array(4).fill("#20DDE0"), ...Array(4).fill("#F5DA43"), ...Array(4).fill("#FF5038")]);
  for (const band of bands) assert.notEqual(band.color, band.unfilledColor);
});

test("the status line and tool markers reference valid theme tokens", () => {
  const { horizontalPadding, ...toolColors } = output.tools.general;
  assert.equal(horizontalPadding, 1);
  assert.equal(output.tools.toolBranch.prefix, "  ");
  const { separatorIcon, ...tokens } = spinner.themeTokens;
  const { prefix, ...thinking } = output.thinkingMessage;
  for (const key of [...Object.values(tokens), ...Object.values(footer.colors),
    output.assistantMessage.color, ...Object.values(thinking), output.tools.toolSpinnerPrefix.color,
    output.tools.toolBranch.color, ...Object.values(toolColors)]) {
    assert.ok(Object.hasOwn(colors, key), key);
  }
  assert.notEqual(output.assistantMessage.prefix, prefix);
});

test("context hexagons form a continuous chain and yield to labels on narrow rows", async () => {
  const { registerHooks } = await import("node:module");
  const { stripVTControlCharacters: plain } = await import("node:util");
  const hooks = registerHooks({
    resolve(name, ctx, next) {
      if (name === "@earendil-works/pi-tui") {
        const mock = 'import { stripVTControlCharacters as plain } from "node:util"; export const visibleWidth = s => plain(s).length;';
        return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(mock) };
      }
      return next(name.endsWith(".js") && name.startsWith(".") ? name.slice(0, -3) + ".ts" : name, ctx);
    },
  });
  const { contextPctSegment } = await import("../extensions/footer/segments/context.ts").finally(() => hooks.deregister());
  const render = width => plain(contextPctSegment.render({
    theme: { fg: (_, text) => text }, options: footer.segmentOptions,
    contextWindow: 128000, contextPercent: 8, width,
  }).content);
  const full = "⬢" + "─⬡".repeat(11) + " 8.0% / 128k";
  assert.equal(render(full.length + 2), full);
  assert.equal(render(full.length + 1), "8.0% / 128k");
});
