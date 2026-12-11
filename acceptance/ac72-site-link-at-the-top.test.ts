// AC72: In `README.md`, before its first `## ` heading, a line holds a Markdown link whose target is exactly
// `https://flight-recorder-site.richardkdrew.workers.dev`, and that same line holds `deliveries`, `stories` and
// `prepared answers`.

import { test } from "node:test";
import assert from "node:assert/strict";

import { readRootFile } from "./front-door-support.ts";
import { SITE, linesBeforeFirstSection, linkTargetsOnLine } from "./site-link-support.ts";

const WORDS = ["deliveries", "stories", "prepared answers"];

test("AC72 before README.md's first ## heading, one line links to the site and holds deliveries, stories and prepared answers", () => {
  const readme = readRootFile("README.md");
  const top = linesBeforeFirstSection(readme);
  const linking = top.filter((line) => linkTargetsOnLine(line, readme).includes(SITE));
  assert.ok(
    linking.length > 0,
    `no line before README.md's first ## heading holds a Markdown link to exactly ${SITE}; those lines:\n${top.join("\n")}`,
  );
  const matching = linking.filter((line) => WORDS.every((word) => line.includes(word)));
  assert.ok(
    matching.length > 0,
    `no line linking to ${SITE} before the first ## heading also holds ${WORDS.map((w) => JSON.stringify(w)).join(", ")}; the lines that link:\n${linking.join("\n")}`,
  );
});
