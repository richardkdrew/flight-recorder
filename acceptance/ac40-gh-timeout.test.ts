// AC40: when `gh` runs for more than 60 seconds, `flight export` says `stopped: could not read the pull requests: `
// and why on stderr and exits 1, and a file already at <file> keeps its bytes. The fake `gh` never settles until
// the signal it is given aborts, so this test waits the real 60 seconds.
// In its own file so it runs alongside the other acceptance tests rather than after them.

import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";

import { exportSetup, exportTo, showE } from "./export-support.ts";
import { assertTook, lines, sha256 } from "./support.ts";

const STOPPED = "stopped: could not read the pull requests: ";

test(`AC40 when gh runs for more than 60 seconds it is stopped: '${STOPPED}' and why, exit 1, and the file at <file> keeps its bytes`, { timeout: 150_000 }, async () => {
  const { log, out, env } = exportSetup();
  writeFileSync(out, '{"an":"earlier export"}\n');
  const before = sha256(out);
  const run = await exportTo(out, log, { env, gh: { kind: "hang" } });
  assert.equal(run.runs.length, 1, showE(run));
  assert.ok(run.runs[0]!.signal instanceof AbortSignal, `gh should be given an AbortSignal\n${showE(run)}`);
  assert.equal(run.code, 1, showE(run));
  const line = lines(run.stderr).find((l) => l.includes(STOPPED));
  assert.ok(line, `stderr should say "${STOPPED}" and why\n${showE(run)}`);
  assert.ok(line.slice(line.indexOf(STOPPED)).trim().length > STOPPED.trim().length, `stderr should say why: ${line}`);
  assertTook(run, { atLeast: 58, under: 100 });
  assert.equal(sha256(out), before, "the file already at <file> changed");
});
