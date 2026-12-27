// Helpers for outcome 002's acceptance tests on a factory log: running the agent's tools through `flight ask` with a
// replayed model, and reading what they return.
//
// The outcome does not name the fields of `delivery_facts` on a factory log, so `FactoryFacts` below is the form these
// tests read. It keeps the names of orc's facts where the fact is the same. A result may hold more fields than these.

import assert from "node:assert/strict";

import type { Event } from "./fixtures/events.ts";
import { notEnoughData, toolUse } from "./fixtures/replies.ts";
import { retroSetup } from "./retro-support.ts";
import { flight, show, toolResultTexts, type Run } from "./support.ts";

export const QUESTION = "What happened in the factory's deliveries?";

/** One delivery's entry in `delivery_facts`' `deliveries`. */
export type FactoryEntry = {
  /** `<project>/<outcome>`. */
  delivery: string;
  project: string;
  /** The issue numbers of its tasks. */
  tasks: (string | number)[];
  build_attempts: {
    count: number;
    /** One per builder run, in the log's order; `events` is what set it back, stopped it or decided it before the next. */
    runs: { id: string; outcome: string; events: { id: string }[] }[];
  };
  /** The rounds sent back and passed, the findings of all of them, and each round. */
  reviews: {
    sent_back: number;
    passed: number;
    blocking: number;
    should_fix: number;
    observation: number;
    rounds: { id: string; verdict: string; blocking: number; should_fix: number; observation: number }[];
  };
  /** `allowed_by` is who allowed it, `owner` or `chief`, and `allowed_id` that decision; null for both when no one has. */
  stops: { id: string; reason: string; kinds?: string[] | null; whose: string; allowed_by: string | null; allowed_id: string | null }[];
  decisions: { owner: { count: number; ids: string[] }; chief: { count: number; ids: string[] } };
  /** One per stop that waited for the Owner and got an answer, in whole minutes. */
  waits: { minutes: number; stop_id: string; answer_id: string }[];
};

export type FactoryFacts = {
  /** Over every delivery asked for. */
  totals: {
    deliveries: number;
    build_attempts: number;
    reviews_sent_back: number;
    reviews_passed: number;
    stops: number;
    decisions_by_owner: number;
    decisions_by_chief: number;
  };
  deliveries: FactoryEntry[];
};

export type Call = readonly [tool: string, input: Record<string, unknown>];

/** The texts of the tool results the last request holds: one per call the run made, in order. */
export function resultsOf(run: Run): string[] {
  return toolResultTexts(run.requests.slice(-1));
}

/** A log of `events`, and each call's result on it, as the model receives it from one `flight ask`. */
export async function callTools(
  events: readonly Event[],
  calls: readonly Call[],
): Promise<{ results: string[]; run: Run; log: string; env: Record<string, string> }> {
  assert.ok(calls.length < 10, "a question has at most 10 model calls");
  const { log, env } = retroSetup(events);
  const run = await flight(["ask", QUESTION, "--log", log], {
    env,
    replies: [...calls.map(([tool, input]) => toolUse(tool, input)), notEnoughData("nothing: this run only reads the tools' results")],
  });
  assert.equal(run.code, 0, show(run));
  const results = resultsOf(run);
  assert.equal(results.length, calls.length, `each call should have one result\n${show(run)}`);
  return { results, run, log, env };
}

/** A tool's result parsed; fails the test with the text when it is not JSON, such as a tool error. */
export function parsed<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    assert.fail(`the tool did not return JSON: ${text.slice(0, 400)}`);
  }
}

/** `delivery_facts`' result on a new log of `events`. */
export async function factoryFacts(events: readonly Event[], input: Record<string, unknown> = {}): Promise<FactoryFacts> {
  const { results } = await callTools(events, [["delivery_facts", input]]);
  const facts = parsed<FactoryFacts>(results[0]!);
  assert.ok(Array.isArray(facts.deliveries), `delivery_facts' result has no list of deliveries: ${results[0]!.slice(0, 400)}`);
  return facts;
}

/** The one entry for the delivery of this name. */
export function entryNamed(facts: FactoryFacts, name: string): FactoryEntry {
  const found = facts.deliveries.filter((d) => d.delivery === name);
  assert.equal(found.length, 1, `the facts should hold one entry for ${name}, and hold ${facts.deliveries.map((d) => d.delivery).join(", ")}`);
  return found[0]!;
}

export const sorted = (values: readonly (string | number)[]): string[] => values.map(String).sort();
