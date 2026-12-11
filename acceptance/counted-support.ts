// Helpers for the counted-answers acceptance tests: calling `delivery_facts` through `flight ask`, reading its
// result, and working out from a delivery's own events what its facts must be.

import assert from "node:assert/strict";

import type { Event } from "./fixtures/events.ts";
import { notEnoughData, toolUse } from "./fixtures/replies.ts";
import type { Script } from "./fixtures/counted.ts";
import { body, retroSetup } from "./retro-support.ts";
import { flight, show, toolResultTexts, type Request, type Run } from "./support.ts";

export const QUESTION = "Which change took the most build attempts?";

export type RunFacts = { id: string; outcome: string; events: { id: string; what: string }[] };
export type Wait = { minutes: number; waited: string; step: string; stop_id: string; answer: string; answer_id: string };
export type Escalation = { id: string; kind: string; count: number; answer: string | null; answer_id: string | null };
export type Entry = {
  delivery: string;
  change: string | null;
  project: string | null;
  build_attempts: { count: number; runs: RunFacts[] };
  code_reviews: { sent_back: number; passed: number; sent_back_ids: string[]; passed_ids: string[] };
  owner_sent_back: { count: number; ids: string[] };
  escalations: Escalation[];
  waits: Wait[];
};
export type Totals = {
  deliveries: number;
  build_attempts: number;
  code_reviews_sent_back: number;
  code_reviews_passed: number;
  owner_sent_back: number;
  escalations: number;
};
export type Facts = {
  totals: Totals;
  most_build_attempts: { count: number; deliveries: string[] } | null;
  longest_wait: (Wait & { delivery: string; change: string | null }) | null;
  deliveries: Entry[];
  left_out: number;
  truncated: boolean;
};

/** The names of the tools the request offers the model. */
export function toolNames(request: Request): string[] {
  const tools = body(request).tools;
  return Array.isArray(tools) ? tools.map((t) => String((t as { name?: unknown }).name)) : [];
}

/** The request's instructions. */
export function systemText(request: Request): string {
  const system = body(request).system;
  if (typeof system === "string") return system;
  if (!Array.isArray(system)) return "";
  return system.map((block) => String((block as { text?: unknown }).text ?? "")).join("\n");
}

export type Asked = { facts: Facts; text: string; log: string; env: Record<string, string> };

/** The result of the one `delivery_facts` call a run made; fails the test when it is not the tool's JSON. */
export function factsOf(run: Run): { facts: Facts; text: string } {
  const texts = toolResultTexts(run.requests);
  assert.equal(texts.length, 1, `the model should receive one tool result\n${show(run)}`);
  const text = texts[0]!;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    assert.fail(`delivery_facts did not return JSON: ${text.slice(0, 300)}`);
  }
  assert.ok(value !== null && typeof value === "object" && Array.isArray((value as Facts).deliveries), `delivery_facts' result has no list of deliveries: ${text.slice(0, 300)}`);
  return { facts: value as Facts, text };
}

/** Calls `delivery_facts` with `input` on `log`, through `flight ask` with a replayed model. */
export async function askFacts(log: string, env: Record<string, string>, input: Record<string, unknown>): Promise<{ facts: Facts; text: string }> {
  const run = await flight(["ask", QUESTION, "--log", log], {
    env,
    replies: [toolUse("delivery_facts", input), notEnoughData("nothing: this run only reads the facts")],
  });
  assert.ok(run.requests.length > 0, `flight ask sent no request\n${show(run)}`);
  assert.ok(toolNames(run.requests[0]!).includes("delivery_facts"), `flight ask offers the model no tool delivery_facts, only ${toolNames(run.requests[0]!).join(", ")}`);
  assert.equal(run.code, 0, show(run));
  return factsOf(run);
}

/** The facts of a new log of `events`. */
export async function factsFor(events: readonly Event[], input: Record<string, unknown> = {}): Promise<Asked> {
  const { log, env } = retroSetup(events);
  return { ...(await askFacts(log, env, input)), log, env };
}

/** The facts' one entry for this delivery. */
export function entryOf(facts: Facts, delivery: string): Entry {
  const found = facts.deliveries.filter((d) => d.delivery === delivery);
  assert.equal(found.length, 1, `the result should hold one entry for delivery ${delivery}`);
  return found[0]!;
}

/** The run of this entry with this event id. */
export function runOf(entry: Entry, id: string): RunFacts {
  const found = entry.build_attempts.runs.filter((r) => r.id === id);
  assert.equal(found.length, 1, `${String(entry.change)}'s build attempts should hold one run ${id}`);
  return found[0]!;
}

/** Every event id and delivery id in the result, wherever it is: every string of 32 hex digits. */
export function idsIn(value: unknown): string[] {
  const found = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === "string") {
      if (/^[0-9a-f]{32}$/.test(v)) found.add(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v !== null && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(value);
  return [...found];
}

export const sorted = (ids: readonly string[]): string[] => [...ids].sort();

// ---------------------------------------------------------------------------------------------------------
// What the spec says a delivery's facts are, worked out from its own events, which a script holds in the log's order.

const is = (e: Event, type: string): boolean => e.type === `orc.${type}.v1`;

/** The label the spec's Approach gives an event under a build attempt; null for an event that is not listed. */
function labelOf(e: Event): string | null {
  const d = e.data;
  if (is(e, "checks.recorded")) return d.passed === false || (typeof d.failed === "number" && d.failed > 0) ? "checks failed" : null;
  if (is(e, "review.recorded") && d.kind === "code") return d.verdict === "pass" ? "code review passed" : "code review sent back";
  if (is(e, "run.escalated")) return `escalated: ${String(d.kind)}`;
  if (is(e, "command.finished") && d.outcome === "stopped") return `stopped: ${String(d.command)}`;
  if (is(e, "owner.decided")) return `owner: ${String(d.decision)}`;
  return null;
}

export function expectedRuns(s: Script): RunFacts[] {
  const runs: RunFacts[] = [];
  for (const e of s.events) {
    if (is(e, "agent.finished") && e.data.agent === "engineering") {
      runs.push({ id: e.id, outcome: String(e.data.outcome), events: [] });
      continue;
    }
    const what = labelOf(e);
    if (what !== null) runs.at(-1)?.events.push({ id: e.id, what });
  }
  return runs;
}

const answerOf = (e: Event): string | null => {
  if (is(e, "owner.judged")) return String(e.data.verdict);
  return is(e, "owner.decided") && e.data.decision !== "merged" ? String(e.data.decision) : null;
};

export function expectedWaits(s: Script): Wait[] {
  const waits: Wait[] = [];
  let escalation: Event | null = null;
  let command: Event | null = null;
  let stoppedSinceAnswer = false;
  for (const e of s.events) {
    if (is(e, "run.escalated")) {
      escalation = e;
      stoppedSinceAnswer = true;
    } else if (is(e, "command.finished")) {
      command = e;
      stoppedSinceAnswer = true;
    }
    const answer = answerOf(e);
    if (answer === null) continue;
    const stop: Event | null = escalation ?? command;
    const besideDecision = is(e, "owner.judged") && !stoppedSinceAnswer;
    if (stop && !besideDecision) {
      const minutes = Math.floor((Date.parse(e.time) - Date.parse(stop.time)) / 60_000);
      waits.push({
        minutes,
        waited: minutes < 60 ? `${String(minutes)} min` : `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min`,
        step: String(escalation ? escalation.data.kind : stop.data.command),
        stop_id: stop.id,
        answer,
        answer_id: e.id,
      });
    }
    escalation = null;
    stoppedSinceAnswer = false;
  }
  return waits.sort((a, b) => b.minutes - a.minutes);
}

export function expectedEscalations(s: Script): Escalation[] {
  return s.events.flatMap((e, i) => {
    if (!is(e, "run.escalated")) return [];
    const answer = s.events.slice(i + 1).find((a) => answerOf(a) !== null);
    return [{ id: e.id, kind: String(e.data.kind), count: Number(e.data.count), answer: answer ? answerOf(answer) : null, answer_id: answer?.id ?? null }];
  });
}

const idsWhere = (s: Script, test: (e: Event) => boolean): string[] => s.events.filter(test).map((e) => e.id);

const codeReview = (verdict: string) => (e: Event): boolean => is(e, "review.recorded") && e.data.kind === "code" && e.data.verdict === verdict;

export const sentBackReviews = (s: Script): string[] => idsWhere(s, codeReview("changes_requested"));
export const passedReviews = (s: Script): string[] => idsWhere(s, codeReview("pass"));
export const ownerSentBack = (s: Script): string[] => idsWhere(s, (e) => is(e, "owner.decided") && e.data.decision === "sent back");

export function expectedTotals(deliveries: readonly Script[]): Totals {
  const sum = (count: (s: Script) => number): number => deliveries.reduce((n, s) => n + count(s), 0);
  return {
    deliveries: deliveries.length,
    build_attempts: sum((s) => expectedRuns(s).length),
    code_reviews_sent_back: sum((s) => sentBackReviews(s).length),
    code_reviews_passed: sum((s) => passedReviews(s).length),
    owner_sent_back: sum((s) => ownerSentBack(s).length),
    escalations: sum((s) => expectedEscalations(s).length),
  };
}

export const lastSegment = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
