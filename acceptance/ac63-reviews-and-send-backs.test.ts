// AC63: each entry gives the count and ids of the delivery's code review rounds sent back and passed, and of the
// owner's `sent back` decisions; spec reviews and `problems` verdicts are counted in none of them.

import { test } from "node:test";
import assert from "node:assert/strict";

import { BIG, COUNTED, COUNTED_DELIVERIES, SENT_BACK_WITH_PROBLEMS } from "./fixtures/counted.ts";
import { entryOf, factsFor, ownerSentBack, passedReviews, sentBackReviews, sorted } from "./counted-support.ts";

test("AC63 each entry counts and lists its code reviews sent back and passed", async () => {
  const { facts } = await factsFor(COUNTED);
  for (const d of COUNTED_DELIVERIES) {
    const { code_reviews: reviews } = entryOf(facts, d.id);
    assert.equal(reviews.sent_back, sentBackReviews(d).length, `${d.change}: sent_back`);
    assert.equal(reviews.passed, passedReviews(d).length, `${d.change}: passed`);
    assert.deepEqual(sorted(reviews.sent_back_ids), sorted(sentBackReviews(d)), `${d.change}: sent_back_ids`);
    assert.deepEqual(sorted(reviews.passed_ids), sorted(passedReviews(d)), `${d.change}: passed_ids`);
  }
});

test("AC63 each entry counts and lists the owner's sent back decisions", async () => {
  const { facts } = await factsFor(COUNTED);
  for (const d of COUNTED_DELIVERIES) {
    const { owner_sent_back: back } = entryOf(facts, d.id);
    assert.equal(back.count, ownerSentBack(d).length, `${d.change}: count`);
    assert.deepEqual(sorted(back.ids), sorted(ownerSentBack(d)), `${d.change}: ids`);
  }
});

test("AC63 spec reviews and the verdict problems are counted in none of them", async () => {
  const { facts } = await factsFor(COUNTED);
  const entry = entryOf(facts, BIG.id);
  // By hand: 2 spec reviews; code reviews sent back after attempts 2, 3, 7, 9, 11 and 13, passed after 8, 10 and 12;
  // sent back by the owner after attempts 3 and 6 to 12.
  assert.deepEqual([entry.code_reviews.sent_back, entry.code_reviews.passed, entry.owner_sent_back.count], [6, 3, 8]);
  const listed = [...entry.code_reviews.sent_back_ids, ...entry.code_reviews.passed_ids, ...entry.owner_sent_back.ids];
  const specReviews = BIG.events.filter((e) => e.type === "orc.review.recorded.v1" && e.data.kind === "spec");
  assert.equal(specReviews.length, 2);
  for (const e of specReviews) assert.ok(!listed.includes(e.id), "a spec review is listed");
  assert.ok(!listed.includes(SENT_BACK_WITH_PROBLEMS.problems), "the verdict problems is listed");
});
