// AC73: In `README.md`, the `## How it was built` section (from that heading up to the next `## ` heading) has a
// line holding a Markdown link whose target is exactly `https://flight-recorder-site.richardkdrew.workers.dev`.

import { test } from "node:test";
import assert from "node:assert/strict";

import { readRootFile } from "./front-door-support.ts";
import { SITE, linkTargetsOnLine, sectionLines } from "./site-link-support.ts";

test("AC73 README.md's ## How it was built section has a line linking to the site", () => {
  const readme = readRootFile("README.md");
  const section = sectionLines(readme, "## How it was built");
  assert.ok(section !== undefined, "README.md has no `## How it was built` heading");
  const linking = section.filter((line) => linkTargetsOnLine(line, readme).includes(SITE));
  assert.ok(
    linking.length > 0,
    `no line of README.md's ## How it was built section holds a Markdown link to exactly ${SITE}; the section:\n${section.join("\n")}`,
  );
});
