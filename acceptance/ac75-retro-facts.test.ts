// AC75: in the request `flight retro` sends on the log of AC60, each entry of `changes` inside `<retro>` has exactly
// the keys accepted, change, delivery, events, facts and project, and its `facts` equals the entry `delivery_facts`
// returns for {"delivery": <that entry's delivery>} on the same log; the retro's request from `flight propose` on
// that log, and from `flight prepare` on a published data set, likewise gives each change the facts that
// `delivery_facts` returns for its delivery on the same events.

import { test } from "node:test";
import assert from "node:assert/strict";

import { COUNTED } from "./fixtures/counted.ts";
import { PREPARE_LINES } from "./fixtures/prepare.ts";
import { notEnoughData } from "./fixtures/replies.ts";
import { askFacts } from "./counted-support.ts";
import { logOf, prepareSetup, prepareTo, requestText, showR } from "./prepare-support.ts";
import { propose, showP } from "./propose-support.ts";
import { retro, retroData, retroSetup } from "./retro-support.ts";
import { show, type Request } from "./support.ts";

type Change = Record<string, unknown> & { delivery: string; change: unknown; facts?: unknown };

/** The `changes` of the request's `<retro>` data. */
function changesOf(request: Request): Change[] {
  const value = retroData(request).value as { changes?: unknown };
  assert.ok(Array.isArray(value.changes), `the <retro> data has no list of changes: ${JSON.stringify(value).slice(0, 500)}`);
  return value.changes as Change[];
}

/** Each change's `facts` is the one entry `delivery_facts` returns for {"delivery": <its delivery>} on `log`. */
async function assertFactsAreTheTools(changes: readonly Change[], log: string, env: Record<string, string>): Promise<void> {
  assert.ok(changes.length >= 2, `the retro should cover at least 2 changes, not ${String(changes.length)}`);
  for (const c of changes) {
    assert.ok("facts" in c, `the change ${String(c.change)} in the <retro> data has no facts: keys ${Object.keys(c).sort().join(", ")}`);
    const { facts } = await askFacts(log, env, { delivery: c.delivery });
    assert.equal(facts.deliveries.length, 1, `delivery_facts for ${c.delivery} should return one entry`);
    assert.deepEqual(c.facts, facts.deliveries[0], `the facts of ${String(c.change)} in the <retro> data should equal delivery_facts' entry for ${c.delivery}`);
  }
}

async function countedRetro() {
  const { log, env } = retroSetup(COUNTED);
  const run = await retro(["--log", log], { env, replies: [notEnoughData("anything")] });
  assert.ok(run.requests.length >= 1, `flight retro sent no request\n${show(run)}`);
  return { run, log, env };
}

test("AC75 each change in flight retro's <retro> data on the log of AC60 has exactly the keys accepted, change, delivery, events, facts and project", async () => {
  const { run } = await countedRetro();
  const changes = changesOf(run.requests[0]!);
  assert.equal(changes.length, 5, `the retro should cover 5 changes\n${show(run)}`);
  for (const c of changes) {
    assert.deepEqual(Object.keys(c).sort(), ["accepted", "change", "delivery", "events", "facts", "project"], `the keys of ${String(c.change)}`);
  }
});

test("AC75 each change's facts in flight retro's <retro> data equal delivery_facts' entry for its delivery on the same log", async () => {
  const { run, log, env } = await countedRetro();
  await assertFactsAreTheTools(changesOf(run.requests[0]!), log, env);
});

test("AC75 flight propose's retro request on the log of AC60 gives each change delivery_facts' entry for its delivery", async () => {
  const { log, env } = retroSetup(COUNTED);
  const run = await propose(["--log", log], { env, replies: [notEnoughData("anything")], answer: "n" });
  assert.ok(run.requests.length >= 1, `flight propose sent no request\n${showP(run)}`);
  assert.ok(requestText(run.requests[0]!).includes("<retro>"), "flight propose's first request should be the retro's");
  await assertFactsAreTheTools(changesOf(run.requests[0]!), log, env);
});

test("AC75 flight prepare's retro request on a published data set gives each change delivery_facts' entry for its delivery on the same events", async () => {
  const { dataSet, out, env } = prepareSetup();
  const run = await prepareTo(dataSet, out, { env });
  const request = run.requests.find((r) => requestText(r).includes("<retro>"));
  assert.ok(request, `flight prepare sent no retro request\n${showR(run)}`);
  const { log, env: logEnv } = logOf(PREPARE_LINES);
  await assertFactsAreTheTools(changesOf(request), log, logEnv);
});
