// AC74: Exactly two lines of `README.md` hold `flight-recorder-site.richardkdrew.workers.dev`, and with those two
// lines removed, `README.md` is byte for byte the `README.md` of commit `d7071a9`, as it was before this change.
// The README of d7071a9 is copied into acceptance/fixtures/readme-d7071a9.md, since CI's shallow checkout has no
// history to read it from.
// The comparison leaves out the `## Install` section on both sides, from its heading up to, but not including, the
// next line starting `## `: cli-sign-in's AC107 rewrites it, and the site-link spec says a later change that edits
// the README replaces AC74 for what it edits.

import { test } from "node:test";
import assert from "node:assert/strict";

import { readRootFile } from "./front-door-support.ts";
import { SITE_HOST, readmeBefore } from "./site-link-support.ts";

test("AC74 exactly two lines of README.md hold the site's host", () => {
  const lines = readRootFile("README.md").split("\n");
  const holding = lines.filter((line) => line.includes(SITE_HOST));
  assert.equal(
    holding.length,
    2,
    `expected exactly 2 lines of README.md to hold ${SITE_HOST}, found ${String(holding.length)}:\n${holding.join("\n")}`,
  );
});

// The lines without the `## Install` section: from its heading up to, but not including, the next line starting `## `.
function withoutInstall(lines: string[]): string[] {
  const start = lines.indexOf("## Install");
  if (start === -1) return lines;
  let end = start + 1;
  while (end < lines.length && !(lines[end] ?? "").startsWith("## ")) end += 1;
  return [...lines.slice(0, start), ...lines.slice(end)];
}

test("AC74 with the lines holding the site's host removed, README.md outside its Install section is byte for byte the README.md of d7071a9", () => {
  const lines = readRootFile("README.md").split("\n");
  const holding = lines.filter((line) => line.includes(SITE_HOST));
  assert.equal(holding.length, 2, `expected exactly 2 lines of README.md to hold ${SITE_HOST}, found ${String(holding.length)}`);
  const rest = withoutInstall(lines.filter((line) => !line.includes(SITE_HOST))).join("\n");
  const before = withoutInstall(readmeBefore().split("\n")).join("\n");
  if (rest === before) return;
  const restLines = rest.split("\n");
  const beforeLines = before.split("\n");
  let at = 0;
  while (at < restLines.length && at < beforeLines.length && restLines[at] === beforeLines[at]) at += 1;
  assert.fail(
    `with its 2 site lines removed, README.md outside its Install section differs from d7071a9's README.md first at line ${String(at + 1)}:\n` +
      `  now:    ${JSON.stringify(restLines[at])}\n  before: ${JSON.stringify(beforeLines[at])}`,
  );
});
