// AC58 (existing): a file that `flight export` writes is accepted by `flight prepare` as it is: on a log of
// flight-recorder events, with gh faked, the file `flight export` writes, given to `flight prepare`, gives a
// prepared file whose dataSet.events is the number of events `flight export` said it wrote.

import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";

import { exportSetup, exportTo, showE } from "./export-support.ts";
import { notEnoughData } from "./fixtures/replies.ts";
import { prepareEnv, prepareTo, readPrepared, showR } from "./prepare-support.ts";
import { sha256 } from "./support.ts";

test("AC58 the file flight export writes, given to flight prepare, gives dataSet.events equal to the events export said it wrote", async () => {
  const { dir, log, out, env } = exportSetup();
  const exported = await exportTo(out, log, { env });
  assert.equal(exported.code, 0, showE(exported));
  const said = /^wrote (\d+) events from /m.exec(exported.stdout);
  assert.ok(said, `flight export did not say how many events it wrote\n${showE(exported)}`);

  // Every question, and the retro if it calls the model, ends in not enough data yet: nothing to cite.
  const replies = Array.from({ length: 6 }, (_, i) => notEnoughData(`PREPARE-EXPORTED-${String(i)}`));
  const prepared = join(dir, "prepared.json");
  const run = await prepareTo(out, prepared, { env: prepareEnv(dir), replies });
  assert.equal(run.code, 0, showR(run));
  const file = readPrepared(prepared, run);
  assert.deepEqual(file.dataSet, { events: Number(said[1]), sha256: sha256(out) });
});
