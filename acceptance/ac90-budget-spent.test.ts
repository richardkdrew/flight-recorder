// AC90: Given `spending` whose `allow()` resolves `false`, `ask()` sends no request and returns the failure
// `budget_spent`, `retro()` sends no request and returns the failure `budget_spent` with its facts (`changes`,
// `leftOut`, `otherNotes`, `since`), and `propose()` sends no request and returns that retro failure with `proposal`
// null; `allow()` is called before each request and never after the last one.
//
// Spending is given with modelId claude-haiku-5-5, the model the core prices (AC92).

import { test } from "node:test";
import assert from "node:assert/strict";

import { DETAIL_EVENTS, EVENTS, GOOD_PROPOSAL, RETRO_REPLY, WITHHELD_RETRO, toolsThenAnswer } from "./fixtures/live.ts";
import {
  HAIKU,
  QUESTION,
  askDeps,
  assertAllowBeforeEachRequest,
  core,
  factsOf,
  harness,
  kindOf,
  plain,
  proposeDeps,
  readerOf,
  retroDeps,
  showTimeline,
  type Harness,
} from "./live-support.ts";

const allows = (h: Harness) => h.timeline.filter((e) => e.kind === "allow").length;

test("AC90 ask() given spending whose allow() resolves false sends no request and returns the failure budget_spent", async () => {
  const h = harness(toolsThenAnswer(2));
  const result = await core.ask(QUESTION, askDeps(readerOf(EVENTS), h, { modelId: HAIKU, spending: h.spending(0) }));
  assert.equal(h.requests.length, 0, `ask() sent a request\n${showTimeline(h.timeline)}`);
  assert.equal(allows(h), 1, `allow() should be asked once\n${showTimeline(h.timeline)}`);
  assert.equal(result.ok, false, `ask() should fail: ${JSON.stringify(result).slice(0, 800)}`);
  assert.equal(kindOf(result), "budget_spent");
});

test("AC90 retro() given spending whose allow() resolves false sends no request and returns budget_spent with its facts", async () => {
  // The facts the code builds for this log, from a retro that is allowed to run.
  const free = harness([RETRO_REPLY]);
  const expected = factsOf(plain(await core.retro(retroDeps(readerOf(DETAIL_EVENTS), free, { modelId: HAIKU }))));
  assert.ok(Array.isArray(expected.changes) && expected.changes.length >= 2, "the detail log should cover at least 2 changes");

  const h = harness([RETRO_REPLY]);
  const result = await core.retro(retroDeps(readerOf(DETAIL_EVENTS), h, { modelId: HAIKU, spending: h.spending(0) }));
  assert.equal(h.requests.length, 0, `retro() sent a request\n${showTimeline(h.timeline)}`);
  assert.equal(allows(h), 1, `allow() should be asked once\n${showTimeline(h.timeline)}`);
  assert.equal(result.ok, false, `retro() should fail: ${JSON.stringify(result).slice(0, 800)}`);
  assert.equal(kindOf(result), "budget_spent");
  assert.deepEqual(factsOf(plain(result)), expected, "the failure should carry the retro's facts");
});

test("AC90 propose() given spending whose allow() resolves false sends no request and returns that retro failure with proposal null", async () => {
  const alone = harness([RETRO_REPLY, GOOD_PROPOSAL]);
  const retroAlone = plain(await core.retro(retroDeps(readerOf(DETAIL_EVENTS), alone, { modelId: HAIKU, spending: alone.spending(0) })));

  const h = harness([RETRO_REPLY, GOOD_PROPOSAL]);
  const result = await core.propose(proposeDeps(readerOf(DETAIL_EVENTS), h, { modelId: HAIKU, spending: h.spending(0) }));
  assert.equal(h.requests.length, 0, `propose() sent a request\n${showTimeline(h.timeline)}`);
  assert.equal(allows(h), 1, `allow() should be asked once\n${showTimeline(h.timeline)}`);
  assert.equal(kindOf(result.retro), "budget_spent", `the retro should fail with budget_spent: ${JSON.stringify(result.retro).slice(0, 800)}`);
  assert.deepEqual(plain(result.retro), retroAlone, "propose()'s retro should be the failure retro() returns");
  assert.equal(result.proposal, null);
});

test("AC90 allow() is called once before each request and never after the last one", async () => {
  const runs: [string, (h: Harness) => Promise<unknown>, Harness][] = [
    ["ask() with 3 requests", (h) => core.ask(QUESTION, askDeps(readerOf(EVENTS), h, { modelId: HAIKU, spending: h.spending() })), harness(toolsThenAnswer(2))],
    ["retro()", (h) => core.retro(retroDeps(readerOf(DETAIL_EVENTS), h, { modelId: HAIKU, spending: h.spending() })), harness([RETRO_REPLY])],
    ["retro() asked twice", (h) => core.retro(retroDeps(readerOf(DETAIL_EVENTS), h, { modelId: HAIKU, spending: h.spending() })), harness([WITHHELD_RETRO, RETRO_REPLY])],
    ["propose()", (h) => core.propose(proposeDeps(readerOf(DETAIL_EVENTS), h, { modelId: HAIKU, spending: h.spending() })), harness([RETRO_REPLY, GOOD_PROPOSAL])],
    [
      "propose() with the retro asked twice",
      (h) => core.propose(proposeDeps(readerOf(DETAIL_EVENTS), h, { modelId: HAIKU, spending: h.spending() })),
      harness([WITHHELD_RETRO, RETRO_REPLY, GOOD_PROPOSAL]),
    ],
  ];
  const expected = [3, 1, 2, 2, 3];
  for (const [i, [what, run, h]] of runs.entries()) {
    await run(h);
    assert.equal(h.requests.length, expected[i], `${what} should send ${String(expected[i])} request(s)\n${showTimeline(h.timeline)}`);
    assertAllowBeforeEachRequest(h.timeline, what);
  }
});
