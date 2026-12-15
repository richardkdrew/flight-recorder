// AC110 (existing): on the log of AC60, `delivery_facts` with {} returns the same result, byte for byte, as before this
// change with only `escalation_kinds` added just after `longest_wait`; and on every recorded case, `ask()`, `retro()`
// and `propose()` send the same requests and return the same results as before this change, except an `ask()`
// request's `system` text and an `ask()` result's `promptHash`. This replaces AC83's first test and AC97's fixture.
//
// fixtures/counted-facts-before.json is the result before this change with escalation_kinds added just after
// longest_wait, as the spec's Approach says, and since then escalation_answers just after escalation_kinds (AC113,
// which replaces the first test and AC97); fixtures/recorded-before-escalation-totals.json is what the recorded
// cases sent and returned before this change, as escalation-totals-support.ts compares them.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { COUNTED } from "./fixtures/counted.ts";
import { factsFor } from "./counted-support.ts";
import { compared, type ComparedRun } from "./escalation-totals-support.ts";
import { runRecordings } from "./recorded-support.ts";

const fixture = (name: string): string => readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");

const FACTS_BEFORE = fixture("counted-facts-before.json");
const RECORDED_BEFORE = JSON.parse(fixture("recorded-before-escalation-totals.json")) as { runs: Record<string, ComparedRun[]> };

test("AC110 on the log of AC60 delivery_facts with {} returns the result from before this change, byte for byte, with only escalation_kinds added just after longest_wait and escalation_answers just after escalation_kinds", async () => {
  const { text } = await factsFor(COUNTED);
  assert.equal(text, FACTS_BEFORE);
});

test("AC110 ask(), retro() and propose() send the same requests and return the same results on every recorded case, but for an ask() request's system text and an ask() result's promptHash", { timeout: 120_000 }, async () => {
  const now = await runRecordings();
  assert.deepEqual(Object.keys(now).sort(), Object.keys(RECORDED_BEFORE.runs).sort(), "the recorded cases are not the ones recorded before this change");
  for (const [name, runs] of Object.entries(now)) {
    const before = RECORDED_BEFORE.runs[name]!;
    assert.deepEqual(
      runs.map((r) => r.call),
      before.map((r) => r.call),
      `${name}: the calls run differ`,
    );
    for (const [i, run] of runs.entries()) {
      const was = before[i]!;
      const is = compared(run);
      const what = `${name}, ${run.call}()`;
      assert.equal(is.requests.length, was.requests.length, `${what} sent ${String(is.requests.length)} request(s), not ${String(was.requests.length)}`);
      for (const [n, hash] of is.requests.entries()) {
        assert.equal(hash, was.requests[n], `${what}: request ${String(n + 1)} differs from before this change:\n${JSON.stringify(run.requests[n]).slice(0, 1500)}`);
      }
      assert.deepEqual(is.result, was.result, `${what} returned a different result from before this change`);
    }
  }
});
