// AC30: `orc-project.toml` at the repository's root holds the line `checks = "ci"`.

import { test } from "node:test";
import assert from "node:assert/strict";

import { linesOf, readRootFile } from "./front-door-support.ts";

test('AC30 orc-project.toml at the root holds the line checks = "ci"', () => {
  const lines = linesOf(readRootFile("orc-project.toml")).map((line) => line.trim());
  assert.ok(lines.includes('checks = "ci"'), `orc-project.toml has no line checks = "ci"; its lines: ${JSON.stringify(lines)}`);
});
