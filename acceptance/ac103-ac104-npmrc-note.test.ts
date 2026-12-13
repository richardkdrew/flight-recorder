// AC103: `AGENTS.md` holds the line ``- `.npmrc` sets `save-exact`, `ignore-scripts` and `engine-strict`, so npm
// commands need no extra flags.`` exactly once, and no line of it holds `is not in the repository yet` or
// `` pass `--ignore-scripts` and `--save-exact` to npm yourself``.
// AC104: `.npmrc` at the repository root still has the lines `save-exact=true`, `ignore-scripts=true` and
// `engine-strict=true`, so what the new note says stays true.
//
// Both read the files as text: `AGENTS.md` split into lines, `.npmrc` split into lines with each line trimmed.

import { test } from "node:test";
import assert from "node:assert/strict";

import { linesOf, readRootFile } from "./front-door-support.ts";

const NOTE =
  "- `.npmrc` sets `save-exact`, `ignore-scripts` and `engine-strict`, so npm commands need no extra flags.";

const STALE = ["is not in the repository yet", " pass `--ignore-scripts` and `--save-exact` to npm yourself"];

test("AC103 AGENTS.md holds the .npmrc note exactly once", () => {
  const count = linesOf(readRootFile("AGENTS.md")).filter((line) => line === NOTE).length;
  assert.equal(count, 1, `AGENTS.md holds the line ${JSON.stringify(NOTE)} ${String(count)} times, not once`);
});

test("AC103 no line of AGENTS.md says .npmrc is missing or that npm needs its flags passed", () => {
  const stale = linesOf(readRootFile("AGENTS.md"))
    .map((line, i) => ({ line, number: i + 1 }))
    .filter(({ line }) => STALE.some((phrase) => line.includes(phrase)))
    .map(({ line, number }) => `line ${String(number)}: ${line}`);
  assert.deepEqual(stale, [], `AGENTS.md still holds the stale note:\n${stale.join("\n")}`);
});

test("AC104 .npmrc still sets save-exact, ignore-scripts and engine-strict", () => {
  const lines = linesOf(readRootFile(".npmrc")).map((line) => line.trim());
  const missing = ["save-exact=true", "ignore-scripts=true", "engine-strict=true"].filter(
    (setting) => !lines.includes(setting),
  );
  assert.deepEqual(missing, [], `.npmrc is missing the lines: ${missing.join(", ")}`);
});
