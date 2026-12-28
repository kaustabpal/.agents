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

test("hexagons share a single stroke and the text fallback has no gaps", async () => {
  const { registerHooks } = await import("node:module");
  const { stripVTControlCharacters: plain } = await import("node:util");
  const hooks = registerHooks({
    resolve(name, ctx, next) {
      if (name === "@earendil-works/pi-tui") {
        const mock = 'import { stripVTControlCharacters as plain } from "node:util"; export const visibleWidth = s => plain(s).length; export const getCapabilities = () => ({images:null}); export let allocateImageId, getCellDimensions, renderImage;';
        return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(mock) };
      }
      return next(name.endsWith(".js") && name.startsWith(".") ? name.slice(0, -3) + ".ts" : name, ctx);
    },
  });
  const { hexStrip } = await import("../extensions/footer/segments/honeycomb.ts");
  const { contextPctSegment } = await import("../extensions/footer/segments/context.ts").finally(() => hooks.deregister());
  const { inflateSync } = await import("node:zlib");
  const colors = Array.from({ length: 12 }, () => ({ r: 32, g: 221, b: 224 }));
  const png = hexStrip(colors, 1, 24, 48);
  const pixels = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
  const alpha = x => pixels[24 * (288 * 4 + 1) + x * 4 + 4];
  assert.equal(alpha(12), 255);
  for (let i = 1; i < 12; i++) {
    const x = Math.floor(1.44 + i * (288 - 2.88) / 12);
    assert.equal(alpha(x + 12), 0);
    assert.equal(alpha(x), 255);
    if (i > 1) {
      const coverage = Array.from({ length: 12 }, (_, j) => alpha(x - 6 + j) / 255);
      assert.ok(Math.abs(coverage.reduce((a, b) => a + b) - 2.88) < 0.02);
    }
  }
  const render = width => plain(contextPctSegment.render({
    theme: { fg: (_, text) => text }, options: footer.segmentOptions,
    contextWindow: 128000, contextPercent: 8, width,
  }).content);
  const full = "⬢" + "⬡".repeat(11) + " 8.0% / 128k";
  assert.equal(render(full.length + 2), full);
  assert.equal(render(full.length + 1), "8.0% / 128k");
});
