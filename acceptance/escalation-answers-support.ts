// Helpers for the escalation-answer-totals acceptance tests (docs/specs/escalation-answer-totals.md).

import assert from "node:assert/strict";

import type { Script } from "./fixtures/counted.ts";
import { expectedEscalations, type Facts } from "./counted-support.ts";

/** One item of `escalation_answers.answers`, in the order of the spec's Approach. */
export type AnswerItem = { answer: string; escalations: number };

/** `escalation_answers`, in the order of the spec's Approach. */
export type EscalationAnswers = { answered: number; unanswered: number; answers: AnswerItem[] };

/** Most escalations first, then by answer by code point. */
const byMostThenAnswer = (a: AnswerItem, b: AnswerItem): number =>
  b.escalations - a.escalations || (a.answer < b.answer ? -1 : a.answer > b.answer ? 1 : 0);

/** The totals of a list of escalations, each with the owner's first answer after it or null. */
export function answersFrom(escalations: readonly { answer: string | null }[]): EscalationAnswers {
  const count = new Map<string, number>();
  let unanswered = 0;
  for (const e of escalations) {
    if (e.answer === null) unanswered++;
    else count.set(e.answer, (count.get(e.answer) ?? 0) + 1);
  }
  return {
    answered: escalations.length - unanswered,
    unanswered,
    answers: [...count].map(([answer, escalations]) => ({ answer, escalations })).sort(byMostThenAnswer),
  };
}

/**
 * What the spec says `escalation_answers` is for these deliveries, worked out from their own events: each
 * escalation's answer is the owner's first answer after it in its delivery (a verdict counts, `merged` never does).
 */
export const expectedAnswers = (deliveries: readonly Script[]): EscalationAnswers =>
  answersFrom(deliveries.flatMap((s) => expectedEscalations(s)));

/** The `escalation_answers` of a result; fails the test when the result has none. */
export function answersOf(facts: Facts | Record<string, unknown>): EscalationAnswers {
  const value = (facts as { escalation_answers?: unknown }).escalation_answers;
  assert.ok(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `delivery_facts' result has no object escalation_answers; its keys are ${Object.keys(facts).join(", ")}`,
  );
  return value as EscalationAnswers;
}

/** Fails the test unless `escalation_answers` is the key just after `escalation_kinds` in the result as sent. */
export function assertJustAfterKinds(text: string): void {
  const keys = Object.keys(JSON.parse(text) as Record<string, unknown>);
  const kinds = keys.indexOf("escalation_kinds");
  assert.ok(kinds >= 0, `delivery_facts' result has no escalation_kinds; its keys are ${keys.join(", ")}`);
  assert.equal(keys[kinds + 1], "escalation_answers", `escalation_answers is not just after escalation_kinds; the keys are ${keys.join(", ")}`);
}
