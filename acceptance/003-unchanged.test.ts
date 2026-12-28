// Outcome 003, criteria 7 and 9, which must still hold: orc's log exported through --log, `flight prepare` on a data set
// of orc's, and `flight retro` and `flight propose` on a factory log, run, send and write what they did before.
// The frozen tests of outcome 002 hold the rest: 002.5 export and prepare on orc's plain fixtures, 002.8 and 002.10 the
// other commands on orc's log, and 002.10 `flight ask` on a factory log.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { FACTORY_RUNS, ORC_RUNS } from "./export-snapshot-support.ts";

const BEFORE = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "export-before.json"), "utf8")) as Record<string, unknown>;

for (const [criterion, runs] of [
  ["003.7", ORC_RUNS],
  ["003.9", FACTORY_RUNS],
] as const) {
  for (const [name, run] of Object.entries(runs)) {
    test(`${criterion} ${name} does what it did before, byte for byte`, async () => {
      assert.ok(BEFORE[name], "fixture: no such run");
      assert.deepEqual(await run(), BEFORE[name]);
    });
  }
}
