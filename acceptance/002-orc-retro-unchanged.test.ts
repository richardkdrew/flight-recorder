// Outcome 002, criterion 8, which must still hold: on logs that hold only orc's events, `flight retro` and `flight
// propose` send and print what they did before the retro learnt the factory's catalogue, byte for byte.
// (002-orc-unchanged.test.ts does the same on the log `flight seed` writes, and for criterion 5.)

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { RUNS } from "./orc-retro-snapshot-support.ts";

const BEFORE = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "orc-retro-before.json"), "utf8")) as Record<string, unknown>;

for (const [name, run] of Object.entries(RUNS)) {
  test(`002.8 ${name}, on a log of orc's events, sends and prints what it did before`, async () => {
    assert.deepEqual(await run(), BEFORE[name]);
  });
}
