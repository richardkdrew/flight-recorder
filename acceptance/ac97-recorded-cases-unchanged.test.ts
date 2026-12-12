// AC97: `ask()`, `retro()` and `propose()` given no `spending` and no `onProgress`, on the recorded cases in
// `apps/cli/tests/recordings/`, send the same requests, in the same order, and return the same results as before
// this change. What they did before is acceptance/fixtures/recorded-before.json.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { runRecordings, sha256Of } from "./recorded-support.ts";

type Before = {
  runs: Record<string, { call: string; requests: string[]; result: unknown }[]>;
};

const BEFORE = JSON.parse(readFileSync(new URL("./fixtures/recorded-before.json", import.meta.url), "utf8")) as Before;

test("AC97 ask(), retro() and propose() send the same requests in the same order, and return the same results, on every recorded case", { timeout: 120_000 }, async () => {
  const now = await runRecordings();
  assert.deepEqual(Object.keys(now).sort(), Object.keys(BEFORE.runs).sort(), "the recorded cases are not the ones recorded before this change");
  for (const [name, runs] of Object.entries(now)) {
    const before = BEFORE.runs[name]!;
    assert.deepEqual(
      runs.map((r) => r.call),
      before.map((r) => r.call),
      `${name}: the calls run differ`,
    );
    for (const [i, run] of runs.entries()) {
      const was = before[i]!;
      const what = `${name}, ${run.call}()`;
      assert.equal(run.requests.length, was.requests.length, `${what} sent ${String(run.requests.length)} request(s), not ${String(was.requests.length)}`);
      for (const [n, body] of run.requests.entries()) {
        assert.equal(sha256Of(body), was.requests[n], `${what}: request ${String(n + 1)} differs from before this change:\n${JSON.stringify(body).slice(0, 1500)}`);
      }
      assert.deepEqual(run.result, was.result, `${what} returned a different result from before this change`);
    }
  }
});
