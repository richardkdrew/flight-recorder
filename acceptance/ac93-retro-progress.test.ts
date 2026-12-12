// AC93: `retro()` and `propose()` given `onProgress` call it, in this order: once with `{kind: "facts", facts}` before
// any request, where `facts` equals the result's `since`, `changes`, `leftOut` and `otherNotes`; with
// `{kind: "request", purpose: "retro"}` just before the retro's request and `{kind: "request", purpose: "retro_retry"}`
// just before its retry; for `propose()`, once with `{kind: "retro", result}`, equal to the returned retro result, then
// `{kind: "request", purpose: "proposal"}` just before the proposal's request. With fewer than 2 accepted changes only
// the `facts` call is made.

import { test } from "node:test";
import assert from "node:assert/strict";

import { DETAIL_EVENTS, GOOD_PROPOSAL, ONE_CHANGE_EVENTS, RETRO_REPLY, WITHHELD_RETRO } from "./fixtures/live.ts";
import { core, factsOf, harness, plain, proposeDeps, readerOf, retroDeps, showTimeline, type Entry, type Harness } from "./live-support.ts";

/** The timeline as steps and requests, each progress step as it was given, each request as "request". */
function shape(h: Harness): unknown[] {
  return h.timeline.map((e: Entry) => (e.kind === "progress" ? plain(e.step) : e.kind));
}

const facts = (result: unknown) => ({ kind: "facts", facts: factsOf(plain(result)) });

test("AC93 retro() calls onProgress with its facts before any request, then request retro just before its request", async () => {
  const h = harness([RETRO_REPLY]);
  const result = await core.retro(retroDeps(readerOf(DETAIL_EVENTS), h, { onProgress: h.onProgress }));
  assert.equal(h.requests.length, 1, showTimeline(h.timeline));
  assert.deepEqual(shape(h), [facts(result), { kind: "request", purpose: "retro" }, "request"], showTimeline(h.timeline));
});

test("AC93 retro() asked twice calls onProgress with request retro_retry just before its retry", async () => {
  const h = harness([WITHHELD_RETRO, RETRO_REPLY]);
  const result = await core.retro(retroDeps(readerOf(DETAIL_EVENTS), h, { onProgress: h.onProgress }));
  assert.equal(h.requests.length, 2, showTimeline(h.timeline));
  assert.deepEqual(
    shape(h),
    [facts(result), { kind: "request", purpose: "retro" }, "request", { kind: "request", purpose: "retro_retry" }, "request"],
    showTimeline(h.timeline),
  );
});

test("AC93 propose() calls onProgress with the facts, request retro, the retro result it returns, then request proposal just before that request", async () => {
  const h = harness([RETRO_REPLY, GOOD_PROPOSAL]);
  const result = await core.propose(proposeDeps(readerOf(DETAIL_EVENTS), h, { onProgress: h.onProgress }));
  assert.equal(h.requests.length, 2, showTimeline(h.timeline));
  assert.deepEqual(
    shape(h),
    [
      facts(result.retro),
      { kind: "request", purpose: "retro" },
      "request",
      { kind: "retro", result: plain(result.retro) },
      { kind: "request", purpose: "proposal" },
      "request",
    ],
    showTimeline(h.timeline),
  );
});

test("AC93 propose() with the retro asked twice calls onProgress with request retro_retry before the retry, then the retro and request proposal", async () => {
  const h = harness([WITHHELD_RETRO, RETRO_REPLY, GOOD_PROPOSAL]);
  const result = await core.propose(proposeDeps(readerOf(DETAIL_EVENTS), h, { onProgress: h.onProgress }));
  assert.equal(h.requests.length, 3, showTimeline(h.timeline));
  assert.deepEqual(
    shape(h),
    [
      facts(result.retro),
      { kind: "request", purpose: "retro" },
      "request",
      { kind: "request", purpose: "retro_retry" },
      "request",
      { kind: "retro", result: plain(result.retro) },
      { kind: "request", purpose: "proposal" },
      "request",
    ],
    showTimeline(h.timeline),
  );
});

test("AC93 with fewer than 2 accepted changes, retro() and propose() call onProgress only with the facts", async () => {
  const r = harness([RETRO_REPLY]);
  const retroResult = await core.retro(retroDeps(readerOf(ONE_CHANGE_EVENTS), r, { onProgress: r.onProgress }));
  assert.equal((factsOf(plain(retroResult)).changes as unknown[]).length, 1, "the log should cover exactly 1 change");
  assert.deepEqual(shape(r), [facts(retroResult)], `retro(): ${showTimeline(r.timeline)}`);

  const p = harness([RETRO_REPLY, GOOD_PROPOSAL]);
  const proposeResult = await core.propose(proposeDeps(readerOf(ONE_CHANGE_EVENTS), p, { onProgress: p.onProgress }));
  assert.deepEqual(shape(p), [facts(proposeResult.retro)], `propose(): ${showTimeline(p.timeline)}`);
});
