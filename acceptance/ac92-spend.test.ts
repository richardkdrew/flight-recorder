// AC92: With `spending` given and `modelId` `claude-haiku-5-5`, after each reply and before the next `allow()`,
// `spend(usd)` is called once with `costUsd("claude-haiku-5-5", usage)` from `@flight/core`, which is
// (input_tokens x 0.10 + cache_creation_input_tokens x 0.125 + cache_read_input_tokens x 0.01 + output_tokens x 0.50)
// / 1,000,000 when the three input counts sum to 100,000 or fewer, and five times that otherwise: a reply with 1,000
// input and 200 output tokens costs 0.0002; with `spending` given and a `modelId` that `costUsd` does not price, the
// call rejects with an error naming the model and sends no request.

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DETAIL_EVENTS,
  EVENTS,
  GOOD_PROPOSAL,
  RETRO_REPLY,
  USAGES,
  WITHHELD_RETRO,
  expectedCost,
  sameUsd,
  toolsThenAnswer,
} from "./fixtures/live.ts";
import type { Reply } from "./fixtures/replies.ts";
import {
  HAIKU,
  QUESTION,
  askDeps,
  core,
  harness,
  proposeDeps,
  readerOf,
  retroDeps,
  showTimeline,
  usageOf,
  withUsage,
  type Entry,
  type Harness,
  type Usage,
} from "./live-support.ts";

/** costUsd from @flight/core, or a failed test saying it is missing. */
function costUsd(model: string, usage: Usage): unknown {
  const fn = (core as Record<string, unknown>).costUsd;
  assert.equal(typeof fn, "function", "@flight/core exports no function costUsd");
  return (fn as (m: string, u: Usage) => unknown)(model, usage);
}

test("AC92 costUsd prices claude-haiku-5-5 as the spec gives: 1,000 input and 200 output tokens cost 0.0002", () => {
  const cost = costUsd(HAIKU, USAGES.small);
  assert.ok(sameUsd(cost, 0.0002), `costUsd gave ${String(cost)}, not 0.0002`);
});

test("AC92 costUsd uses the base prices when the three input counts sum to 100,000 or fewer, and five times them above", () => {
  const cases: [string, Usage, number][] = [
    ["1,000 input and 200 output", USAGES.small, 0.0002],
    ["input, cache writes and cache reads summing to exactly 100,000", USAGES.atTheLine, 0.0101],
    ["input, cache writes and cache reads summing to 100,001", USAGES.pastTheLine, 0.05375005],
    ["only cache reads and output", USAGES.cached, 0.002],
  ];
  for (const [name, usage, usd] of cases) {
    assert.ok(sameUsd(expectedCost(usage), usd), `the test's own sum is wrong for ${name}`);
    const cost = costUsd(HAIKU, usage);
    assert.ok(sameUsd(cost, usd), `${name}: costUsd gave ${String(cost)}, not ${String(usd)}`);
  }
});

/** Checks that after each request, before the next allow(), spend() is called once with that reply's cost. */
function assertSpentAfterEachReply(h: Harness, replies: readonly Reply[], what: string): void {
  const requests = h.timeline.flatMap((e, i) => (e.kind === "request" ? [i] : []));
  assert.ok(requests.length > 0, `${what}: no request was sent`);
  for (const [n, at] of requests.entries()) {
    const nextAllow = h.timeline.findIndex((e, i) => i > at && e.kind === "allow");
    const until = nextAllow === -1 ? h.timeline.length : nextAllow;
    const spends = h.timeline.slice(at + 1, until).filter((e): e is Extract<Entry, { kind: "spend" }> => e.kind === "spend");
    assert.equal(spends.length, 1, `${what}: spend() should be called once after request ${String(n + 1)} and before the next allow()\n${showTimeline(h.timeline)}`);
    const usage = usageOf(replies[n]!);
    const cost = costUsd(HAIKU, usage);
    assert.ok(sameUsd(spends[0]!.usd, cost as number), `${what}: reply ${String(n + 1)} was spent as ${String(spends[0]!.usd)}, not costUsd's ${String(cost)}`);
    assert.ok(sameUsd(spends[0]!.usd, expectedCost(usage)), `${what}: reply ${String(n + 1)} was spent as ${String(spends[0]!.usd)}, not ${String(expectedCost(usage))}`);
  }
  // Nothing is spent before the first request.
  assert.ok(!h.timeline.slice(0, requests[0]).some((e) => e.kind === "spend"), `${what}: spend() was called before any reply\n${showTimeline(h.timeline)}`);
}

test("AC92 ask() calls spend() once after each reply, before the next allow(), with costUsd of that reply's usage", async () => {
  const [a, b, c] = toolsThenAnswer(2);
  const replies = [withUsage(a!, USAGES.small), withUsage(b!, USAGES.atTheLine), withUsage(c!, USAGES.pastTheLine)];
  const h = harness(replies);
  await core.ask(QUESTION, askDeps(readerOf(EVENTS), h, { modelId: HAIKU, spending: h.spending() }));
  assert.equal(h.requests.length, 3, `ask() should send 3 requests\n${showTimeline(h.timeline)}`);
  assertSpentAfterEachReply(h, replies, "ask()");
});

test("AC92 retro() asked twice calls spend() once after each reply, before the next allow(), with costUsd of its usage", async () => {
  const replies = [withUsage(WITHHELD_RETRO, USAGES.pastTheLine), withUsage(RETRO_REPLY, USAGES.cached)];
  const h = harness(replies);
  await core.retro(retroDeps(readerOf(DETAIL_EVENTS), h, { modelId: HAIKU, spending: h.spending() }));
  assert.equal(h.requests.length, 2, `retro() should send 2 requests\n${showTimeline(h.timeline)}`);
  assertSpentAfterEachReply(h, replies, "retro()");
});

test("AC92 propose() calls spend() once after the retro's reply and once after the proposal's, with costUsd of each usage", async () => {
  const replies = [withUsage(RETRO_REPLY, USAGES.atTheLine), withUsage(GOOD_PROPOSAL, USAGES.small)];
  const h = harness(replies);
  await core.propose(proposeDeps(readerOf(DETAIL_EVENTS), h, { modelId: HAIKU, spending: h.spending() }));
  assert.equal(h.requests.length, 2, `propose() should send 2 requests\n${showTimeline(h.timeline)}`);
  assertSpentAfterEachReply(h, replies, "propose()");
});

for (const model of ["claude-sonnet-5-5", "claude-unpriced-0-0"]) {
  test(`AC92 with spending given and modelId ${model}, which costUsd does not price, each call rejects naming the model and sends no request`, async () => {
    const calls: [string, (h: Harness) => Promise<unknown>, Harness][] = [
      ["ask()", (h) => core.ask(QUESTION, askDeps(readerOf(EVENTS), h, { modelId: model, spending: h.spending() })), harness(toolsThenAnswer(1))],
      ["retro()", (h) => core.retro(retroDeps(readerOf(DETAIL_EVENTS), h, { modelId: model, spending: h.spending() })), harness([RETRO_REPLY])],
      ["propose()", (h) => core.propose(proposeDeps(readerOf(DETAIL_EVENTS), h, { modelId: model, spending: h.spending() })), harness([RETRO_REPLY, GOOD_PROPOSAL])],
    ];
    for (const [what, call, h] of calls) {
      await assert.rejects(
        call(h),
        (error: unknown) => error instanceof Error && error.message.includes(model),
        `${what} should reject with an error naming ${model}`,
      );
      assert.equal(h.requests.length, 0, `${what} sent a request\n${showTimeline(h.timeline)}`);
    }
  });
}
