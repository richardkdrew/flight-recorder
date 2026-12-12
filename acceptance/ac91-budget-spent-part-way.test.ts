// AC91: When `allow()` resolves `true` for the first n requests and `false` after: `ask()` on replies that would call
// tools 5 times sends exactly n requests for each n from 1 to 4 and returns `budget_spent`; a `retro()` whose first
// reply is withheld sends 1 request and returns `budget_spent` instead of asking again; `propose()` with n = 1, after a
// retro that printed a cause, returns that retro's outcome unchanged and the proposal failure `budget_spent`, having
// sent 1 request.
//
// Spending is given with modelId claude-haiku-5-5, the model the core prices (AC92).

import { test } from "node:test";
import assert from "node:assert/strict";

import { DETAIL_EVENTS, EVENTS, GOOD_PROPOSAL, RETRO_REPLY, WITHHELD_RETRO, toolsThenAnswer } from "./fixtures/live.ts";
import {
  HAIKU,
  QUESTION,
  askDeps,
  core,
  harness,
  kindOf,
  plain,
  proposeDeps,
  readerOf,
  retroDeps,
  showTimeline,
} from "./live-support.ts";

for (const n of [1, 2, 3, 4]) {
  test(`AC91 ask() on replies that would call tools 5 times, allowed ${String(n)} request(s), sends exactly ${String(n)} and returns budget_spent`, async () => {
    const h = harness(toolsThenAnswer(5));
    const result = await core.ask(QUESTION, askDeps(readerOf(EVENTS), h, { modelId: HAIKU, spending: h.spending(n) }));
    assert.equal(h.requests.length, n, `ask() should send exactly ${String(n)} request(s)\n${showTimeline(h.timeline)}`);
    assert.equal(result.ok, false, `ask() should fail, never return a partial answer: ${JSON.stringify(result).slice(0, 800)}`);
    assert.equal(kindOf(result), "budget_spent", `ask() should fail with budget_spent\n${showTimeline(h.timeline)}`);
  });
}

test("AC91 a retro() whose first reply is withheld, allowed 1 request, sends 1 and returns budget_spent instead of asking again", async () => {
  const h = harness([WITHHELD_RETRO, RETRO_REPLY]);
  const result = await core.retro(retroDeps(readerOf(DETAIL_EVENTS), h, { modelId: HAIKU, spending: h.spending(1) }));
  assert.equal(h.requests.length, 1, `retro() should send 1 request\n${showTimeline(h.timeline)}`);
  assert.equal(result.ok, false, `retro() should fail: ${JSON.stringify(result).slice(0, 800)}`);
  assert.equal(kindOf(result), "budget_spent", `retro() should fail with budget_spent, not withheld\n${showTimeline(h.timeline)}`);
});

test("AC91 propose() allowed 1 request, after a retro that printed a cause, returns that retro unchanged and the proposal failure budget_spent", async () => {
  // The retro as it ends when nothing stops it.
  const free = harness([RETRO_REPLY]);
  const expected = plain(await core.retro(retroDeps(readerOf(DETAIL_EVENTS), free, { modelId: HAIKU })));
  assert.equal(kindOf(expected), "retro");
  assert.ok((expected as { value: { causes: unknown[] } }).value.causes.length > 0, "the retro should print at least one cause");

  const h = harness([RETRO_REPLY, GOOD_PROPOSAL]);
  const result = await core.propose(proposeDeps(readerOf(DETAIL_EVENTS), h, { modelId: HAIKU, spending: h.spending(1) }));
  assert.equal(h.requests.length, 1, `propose() should send 1 request\n${showTimeline(h.timeline)}`);
  assert.deepEqual(plain(result.retro), expected, "propose()'s retro should be the retro's outcome, unchanged");
  assert.ok(result.proposal !== null, "propose() should return the proposal's failure, not null");
  assert.equal(result.proposal.ok, false, `the proposal should fail: ${JSON.stringify(result.proposal).slice(0, 800)}`);
  assert.equal(kindOf(result.proposal), "budget_spent");
});
