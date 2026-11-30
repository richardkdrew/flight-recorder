// AC27: `README.md` at the repository's root holds, each as written, the strings the spec lists, a link to the
// repository's pull requests, a link to `docs/ARCHITECTURE.md` and a link to `LICENSE`; and no line of it
// 40 characters or longer appears, trimmed, as a line of `docs/ARCHITECTURE.md`.

import { test } from "node:test";
import assert from "node:assert/strict";

import { collapse, linesOf, readRootFile } from "./front-door-support.ts";

const STRINGS = [
  "The factory built the thing that critiques the factory",
  "make setup",
  "make install",
  "ANTHROPIC_API_KEY",
  "flight seed",
  "flight ask",
  "flight retro",
  "flight propose",
  "flight propose --log /tmp/flight-demo.db",
  "[y/N]",
  "withheld",
  "opens an issue only for the factory's owner",
  "--log",
  "data/synthetic/events.jsonl",
];

/** Every link target in the Markdown: inline links, reference definitions, autolinks and bare URLs. */
function linkTargets(markdown: string): string[] {
  const targets: string[] = [];
  for (const m of markdown.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g)) targets.push(m[1]!);
  for (const m of markdown.matchAll(/^ {0,3}\[[^\]]+\]:\s*<?([^\s>]+)>?/gm)) targets.push(m[1]!);
  for (const m of markdown.matchAll(/<(https?:\/\/[^>\s]+)>/g)) targets.push(m[1]!);
  for (const m of markdown.matchAll(/(?:^|[\s(])(https?:\/\/[^\s<>)\]]+)/gm)) targets.push(m[1]!);
  return targets;
}

/** A relative link's path, without a leading `./` or a `#fragment`. */
function relativePath(target: string): string {
  return target.replace(/^\.\//, "").replace(/#.*$/, "");
}

test("AC27 README.md holds each of the spec's strings as written", () => {
  const readme = collapse(readRootFile("README.md"));
  const missing = STRINGS.filter((s) => !readme.includes(s));
  assert.deepEqual(missing, [], `README.md does not hold, as written: ${missing.map((s) => JSON.stringify(s)).join(", ")}`);
});

test("AC27 README.md links to https://github.com/richardkdrew/flight-recorder/pulls, docs/ARCHITECTURE.md and LICENSE", () => {
  const targets = linkTargets(readRootFile("README.md"));
  const shown = `its links: ${JSON.stringify(targets)}`;
  assert.ok(
    targets.some((t) => /^https:\/\/github\.com\/richardkdrew\/flight-recorder\/pulls(?:[/?#].*)?$/.test(t)),
    `README.md has no link to https://github.com/richardkdrew/flight-recorder/pulls; ${shown}`,
  );
  assert.ok(
    targets.some((t) => relativePath(t) === "docs/ARCHITECTURE.md"),
    `README.md has no link to docs/ARCHITECTURE.md; ${shown}`,
  );
  assert.ok(targets.some((t) => relativePath(t) === "LICENSE"), `README.md has no link to LICENSE; ${shown}`);
});

test("AC27 no line of README.md 40 characters or longer appears, trimmed, as a line of docs/ARCHITECTURE.md", () => {
  const readme = readRootFile("README.md");
  const architecture = new Set(linesOf(readRootFile("docs/ARCHITECTURE.md")).map((line) => line.trim()));
  const copied = linesOf(readme)
    .map((line) => line.trim())
    .filter((line) => line.length >= 40 && architecture.has(line));
  assert.deepEqual(copied, [], `README.md copies these lines of docs/ARCHITECTURE.md:\n${copied.join("\n")}`);
});
