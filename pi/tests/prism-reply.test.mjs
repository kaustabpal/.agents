import assert from "node:assert/strict";
import test from "node:test";
import { compactSources, replyTheme } from "../extensions/styled-outputs/reply.ts";

test("legacy citations stay beside their claims and preserve URLs", () => {
  const url = "https://example.com/watch?v=123&lang=en";
  const source = "Source: News Today (" + url + ")";
  const link = "[News Today](<" + url + ">)";
  const rendered = compactSources("One. " + source + "\n\nTwo. " + source + ".");
  assert.equal(rendered, "One. " + link + "\n\nTwo. " + link + ".");
  assert.equal(compactSources(rendered), rendered);
});

test("leave code, partial citations and authored links alone", () => {
  const source = "Source: News (https://example.com)";
  for (const text of ["~~~\n" + source + "\n~~~", "`" + source + "`", source.slice(0,-1),
    "Source: [News](https://example.com)", source + " more", "Source: Shell (file:///tmp/a)"]) {
    assert.equal(compactSources(text), text);
  }
});

test("only Prism changes bold prose and unordered markers", () => {
  const base = { bold: s => s, listBullet: s => s };
  const theme = { name: "phosphor-prism", getFgAnsi: key => "<" + key + ">" };
  const reply = replyTheme(base, () => theme);
  assert.equal(reply.bold("<text>word<mdCode>code"), "<syntaxFunction>word<mdCode>code");
  assert.equal(reply.listBullet("- [ ] "), "• [ ] ");
  assert.equal(reply.listBullet("2. "), "2. ");
  theme.name = "phosphor";
  assert.equal(reply.bold("<text>word"), "<text>word");
  assert.equal(reply.listBullet("- "), "- ");
});

test("the inner prose color cannot override a Prism link label", () => {
  const base = { link: text => "<mdLink>" + text };
  const theme = { name: "phosphor-prism", getFgAnsi: key => "<" + key + ">" };
  const reply = replyTheme(base, () => theme);
  assert.equal(reply.link("<underline><text>AP"), "<mdLink><underline><mdLink>AP");
  theme.name = "phosphor";
  assert.equal(reply.link("<underline><text>AP"), "<mdLink><underline><text>AP");
});
