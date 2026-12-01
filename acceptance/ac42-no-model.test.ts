// AC42: `flight export` sends no request to the model and works with `ANTHROPIC_API_KEY` unset; the log's bytes
// are identical after it runs, and it creates no file other than <file> (and the `-wal` and `-shm` files SQLite
// leaves beside the log).

import { test } from "node:test";
import assert from "node:assert/strict";
import { join, relative } from "node:path";

import { exportSetup, exported, exportTo, filesUnder, showE } from "./export-support.ts";
import { sha256 } from "./support.ts";

test("AC42 flight export sends no request and works with ANTHROPIC_API_KEY unset", async () => {
  const { log, out, env } = exportSetup();
  assert.ok(!("ANTHROPIC_API_KEY" in env));
  const run = await exportTo(out, log, { env });
  assert.equal(run.fetches.length, 0, `it sent a request: ${run.fetches.join(", ")}\n${showE(run)}`);
  assert.equal(run.code, 0, showE(run));
  assert.ok(exported(out, run).length > 0, "the export is empty");
});

test("AC42 the log's bytes are identical after flight export runs", async () => {
  const { log, out, env } = exportSetup();
  const before = sha256(log);
  const run = await exportTo(out, log, { env });
  assert.equal(run.code, 0, showE(run));
  assert.equal(sha256(log), before, "the log's bytes changed");
});

test("AC42 flight export creates no file other than <file>, and the -wal and -shm files beside the log", async () => {
  const { dir, log, out, env } = exportSetup();
  const before = filesUnder(dir);
  const run = await exportTo(out, log, { env });
  assert.equal(run.code, 0, showE(run));
  const allowed = new Set([...before, relative(dir, out), relative(dir, `${log}-wal`), relative(dir, `${log}-shm`)]);
  const made = filesUnder(dir).filter((f) => !allowed.has(f));
  assert.deepEqual(made, [], `it created files other than <file> under ${dir}`);
  assert.ok(filesUnder(join(dir, "published")).includes("events.jsonl"), `no file at <file>\n${showE(run)}`);
});
