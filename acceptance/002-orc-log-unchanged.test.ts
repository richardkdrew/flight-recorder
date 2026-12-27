// Outcome 002, criterion 8 (must still hold): on a log that holds only orc's events, such as the one `flight seed`
// writes, `flight ask`, `flight retro` and `flight propose` give what they gave before the outcome.
// fixtures/orc-log-before.json is what they gave on commit d55cfc5, before any of its code: what each printed, the
// facts from the log it sent the model, and the issue propose opened, on orc's repository.
// The other frozen tests, which run on orc's events, hold the rest of this criterion.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { givenOnTheSeededLog } from "./orc-log-support.ts";

const BEFORE = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "orc-log-before.json"), "utf8")) as Awaited<
  ReturnType<typeof givenOnTheSeededLog>
>;

const now = givenOnTheSeededLog();

for (const command of ["ask", "retro", "propose"] as const) {
  test(`002.8 on the log flight seed writes, flight ${command} gives what it gave before`, async () => {
    const { [command]: is } = await now;
    const was = BEFORE[command];
    assert.equal(is.code, was.code);
    assert.equal(is.stdout, was.stdout);
    assert.deepEqual(is.facts, was.facts, `the facts ${command} sent the model differ`);
    assert.deepEqual(is.issues, was.issues);
  });
}
