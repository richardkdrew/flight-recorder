// AC88: `ask()`, `retro()` and `propose()` from `@flight/core`, given `modelId: "claude-haiku-5-5"` in their deps,
// send every request with `model` `claude-haiku-5-5`, and every record they return (`record`, and a proposal's
// `record` and `drafted.model`) names `claude-haiku-5-5`; given no `modelId`, every request and record names
// `claude-sonnet-5-5`.

import { test } from "node:test";
import assert from "node:assert/strict";

import { DETAIL_EVENTS, EVENTS, GOOD_PROPOSAL, RETRO_REPLY, WITHHELD_RETRO, toolsThenAnswer } from "./fixtures/live.ts";
import {
  HAIKU,
  QUESTION,
  SONNET,
  askDeps,
  core,
  harness,
  kindOf,
  proposeDeps,
  readerOf,
  recordOf,
  retroDeps,
  showTimeline,
  type Harness,
} from "./live-support.ts";

const CASES = [
  ["given modelId claude-haiku-5-5", { modelId: HAIKU }, HAIKU],
  ["given no modelId", {}, SONNET],
] as const;

function assertEveryRequest(h: Harness, model: string, what: string): void {
  assert.ok(h.requests.length > 0, `${what}: no request was sent`);
  for (const [i, body] of h.requests.entries()) {
    assert.equal(body.model, model, `${what}: request ${String(i + 1)} has model ${String(body.model)}\n${showTimeline(h.timeline)}`);
  }
}

function assertRecord(record: Record<string, unknown> | null, model: string, what: string): void {
  assert.ok(record !== null, `${what}: no record was returned`);
  assert.equal(record.model, model, `${what}: the record names ${String(record.model)}`);
}

test("AC88 ask() sends every request with the model it is given, claude-sonnet-5-5 when none, and its record names it", async () => {
  for (const [name, extra, model] of CASES) {
    const h = harness(toolsThenAnswer(2));
    const result = await core.ask(QUESTION, askDeps(readerOf(EVENTS), h, extra));
    assert.equal(h.requests.length, 3, `ask() should send 3 requests\n${showTimeline(h.timeline)}`);
    assertEveryRequest(h, model, `ask() ${name}`);
    assert.equal(kindOf(result), "answer", `ask() should answer: ${JSON.stringify(result).slice(0, 800)}`);
    assertRecord(recordOf(result), model, `ask()'s record ${name}`);
  }
});

test("AC88 a failed ask() names the model it is given in its record, claude-sonnet-5-5 when none", async () => {
  for (const [name, extra, model] of CASES) {
    // Two tool calls under a cap of 2 calls: the question stops at its cap.
    const h = harness(toolsThenAnswer(3));
    const result = await core.ask(QUESTION, askDeps(readerOf(EVENTS), h, { ...extra, limits: { modelCalls: 2 } }));
    assert.equal(kindOf(result), "call_cap", `ask() should stop at its cap: ${JSON.stringify(result).slice(0, 800)}`);
    assertEveryRequest(h, model, `ask() ${name}`);
    assertRecord(recordOf(result), model, `the failure's record ${name}`);
  }
});

test("AC88 retro() sends every request, its retry too, with the model it is given, claude-sonnet-5-5 when none, and its records name it", async () => {
  for (const [name, extra, model] of CASES) {
    const once = harness([RETRO_REPLY]);
    const result = await core.retro(retroDeps(readerOf(DETAIL_EVENTS), once, extra));
    assert.equal(kindOf(result), "retro", `retro() should return a retro: ${JSON.stringify(result).slice(0, 800)}`);
    assert.equal(once.requests.length, 1);
    assertEveryRequest(once, model, `retro() ${name}`);
    assertRecord(recordOf(result), model, `retro()'s record ${name}`);

    const twice = harness([WITHHELD_RETRO, WITHHELD_RETRO]);
    const failed = await core.retro(retroDeps(readerOf(DETAIL_EVENTS), twice, extra));
    assert.equal(kindOf(failed), "withheld", `the retro should be withheld twice: ${JSON.stringify(failed).slice(0, 800)}`);
    assert.equal(twice.requests.length, 2, `the retro should be asked twice\n${showTimeline(twice.timeline)}`);
    assertEveryRequest(twice, model, `retro() asked twice ${name}`);
    assertRecord(recordOf(failed), model, `the withheld retro's record ${name}`);
  }
});

test("AC88 propose() sends every request with the model it is given, claude-sonnet-5-5 when none, and its records and drafted.model name it", async () => {
  for (const [name, extra, model] of CASES) {
    const h = harness([WITHHELD_RETRO, RETRO_REPLY, GOOD_PROPOSAL]);
    const result = await core.propose(proposeDeps(readerOf(DETAIL_EVENTS), h, extra));
    assert.equal(h.requests.length, 3, `propose() should send 3 requests\n${showTimeline(h.timeline)}`);
    assertEveryRequest(h, model, `propose() ${name}`);
    assert.equal(kindOf(result.retro), "retro", `the retro should pass on its retry: ${JSON.stringify(result.retro).slice(0, 800)}`);
    assertRecord(recordOf(result.retro), model, `the retro's record ${name}`);
    assertRecord(result.retroFirstAttempt as Record<string, unknown> | null, model, `the retro's first attempt's record ${name}`);
    assert.ok(result.proposal !== null, "propose() made no proposal call");
    assert.equal(kindOf(result.proposal), "proposal", `the proposal should pass: ${JSON.stringify(result.proposal).slice(0, 800)}`);
    assertRecord(recordOf(result.proposal), model, `the proposal's record ${name}`);
    const proposal = (result.proposal as { value: { proposal: { drafted: { model: unknown } } } }).value.proposal;
    assert.equal(proposal.drafted.model, model, `${name}: drafted.model is ${String(proposal.drafted.model)}`);
  }
});
