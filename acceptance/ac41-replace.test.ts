// AC41: when <file> already exists, `flight export` replaces it, and two runs on the same log with the same `gh`
// output write byte-identical files.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { exportSetup, exported, exportTo, showE } from "./export-support.ts";

test("AC41 two runs on the same log with the same gh output write byte-identical files", async () => {
  const { dir, log, out, env } = exportSetup();
  const first = await exportTo(out, log, { env });
  assert.equal(first.code, 0, showE(first));
  const second = join(dir, "published", "again.jsonl");
  const run = await exportTo(second, log, { env });
  assert.equal(run.code, 0, showE(run));
  assert.ok(exported(out, first).length > 0, "the export is empty");
  assert.deepEqual(readFileSync(second), readFileSync(out), "the two exports differ");
});

test("AC41 when <file> already exists, flight export replaces it with what it would write to a new file, exit 0", async () => {
  const { dir, log, out, env } = exportSetup();
  const fresh = join(dir, "published", "fresh.jsonl");
  const run = await exportTo(fresh, log, { env });
  assert.equal(run.code, 0, showE(run));
  const expected = readFileSync(fresh);

  // An earlier file, longer than the export, so a write that does not replace it leaves its tail behind.
  writeFileSync(out, `${'{"an":"earlier export"}\n'.repeat(2000)}`);
  assert.ok(readFileSync(out).length > expected.length);
  const replaced = await exportTo(out, log, { env });
  assert.equal(replaced.code, 0, showE(replaced));
  assert.deepEqual(readFileSync(out), expected, "the file at <file> is not exactly the new export");
});
