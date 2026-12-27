// AC74: Exactly two lines of `README.md` hold `flight-recorder-site.richardkdrew.workers.dev`, and with those two
// lines removed, `README.md` is byte for byte the `README.md` of commit `d7071a9`, as it was before this change.
// The README of d7071a9 is copied into acceptance/fixtures/readme-d7071a9.md, since CI's shallow checkout has no
// history to read it from.
// The comparison leaves out the `## Install` section on both sides, from its heading up to, but not including, the
// next line starting `## `: cli-sign-in's AC107 rewrites it, and the site-link spec says a later change that edits
// the README replaces AC74 for what it edits.
// It leaves out what `## On a factory's own log` says too, but not its heading: outcome 002 changes where the default
// log is, so that section's text is checked on its own, for the default log's new path and that it is read only.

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

const LOG_HEADING = "## On a factory's own log";

// The text of the `## On a factory's own log` section, without its heading, and the lines around that text.
function splitLogText(lines: string[]): { text: string[]; around: string[] } {
  const heading = lines.indexOf(LOG_HEADING);
  assert.ok(heading >= 0, `README.md has no line "${LOG_HEADING}"`);
  const start = heading + 1;
  let end = start;
  while (end < lines.length && !(lines[end] ?? "").startsWith("## ")) end += 1;
  return { text: lines.slice(start, end), around: [...lines.slice(0, start), ...lines.slice(end)] };
}

test("AC74 (002.1) README.md's section on a factory's own log names the factory's log and where it is without XDG_STATE_HOME", () => {
  const text = splitLogText(readRootFile("README.md").split("\n")).text.join("\n");
  for (const path of ["$XDG_STATE_HOME/factory/events.db", "~/.local/state/factory/events.db"]) {
    assert.ok(text.includes(path), `"${LOG_HEADING}" does not hold ${path}:\n${text}`);
  }
});

test("AC74 README.md's section on a factory's own log still says the log is opened read-only", () => {
  const text = splitLogText(readRootFile("README.md").split("\n")).text.join("\n");
  assert.ok(text.includes("read-only"), `"${LOG_HEADING}" does not say read-only:\n${text}`);
});

test("AC74 with the lines holding the site's host removed, README.md outside its Install section and its text on the default log is byte for byte the README.md of d7071a9", () => {
  const lines = readRootFile("README.md").split("\n");
  const holding = lines.filter((line) => line.includes(SITE_HOST));
  assert.equal(holding.length, 2, `expected exactly 2 lines of README.md to hold ${SITE_HOST}, found ${String(holding.length)}`);
  const rest = splitLogText(withoutInstall(lines.filter((line) => !line.includes(SITE_HOST)))).around.join("\n");
  const before = splitLogText(withoutInstall(readmeBefore().split("\n"))).around.join("\n");
  if (rest === before) return;
  const restLines = rest.split("\n");
  const beforeLines = before.split("\n");
  let at = 0;
  while (at < restLines.length && at < beforeLines.length && restLines[at] === beforeLines[at]) at += 1;
  assert.fail(
    `with its 2 site lines removed, README.md outside its Install section and its text on the default log differs from d7071a9's README.md first at line ${String(at + 1)}:\n` +
      `  now:    ${JSON.stringify(restLines[at])}\n  before: ${JSON.stringify(beforeLines[at])}`,
  );
});
