// The facts the `delivery_facts` tool gives on the factory's log: each delivery's counts and waiting times with the
// event ids behind them, and the totals over all of them, so the model never counts events itself. The field names are
// the tool's result as the model reads it; where a fact is the same as orc's (`delivery-facts.ts`), so is its name.

import type { FactoryCatalogue } from "./catalogue.ts";
import {
  buildAttempts,
  decisionIds,
  field,
  ownerWaits,
  tasksOf,
  taskStops,
  waitedText,
  type LogEvent,
} from "./delivery-events.ts";
import { projectName } from "./log.ts";

/** The most items one list of the summary holds, so the summary fits the tool's cap whatever the log holds. */
export const SUMMARY_LIST_CAP = 20;

/** How many findings of each kind a review, or several, recorded. */
interface Findings {
  readonly blocking: number;
  readonly should_fix: number;
  readonly observation: number;
}

interface FactoryBuildAttempt {
  readonly id: string;
  readonly task: string | null;
  /** The run's own outcome, as the log holds it. */
  readonly outcome: string;
  /** What set it back, stopped it or decided it before the same task's next one. */
  readonly events: readonly { readonly id: string; readonly what: string }[];
}

interface ReviewRound extends Findings {
  readonly id: string;
  readonly task: string | null;
  readonly verdict: string;
}

interface StopFact {
  readonly id: string;
  readonly task: string | null;
  readonly reason: string;
  /** The kinds of a rule stop; empty for any other. */
  readonly kinds: readonly string[];
  readonly count: number | null;
  /** Who has to decide it. */
  readonly whose: string;
  /** Who took the next decision on its task that allowed it, and that decision; null for both when there is none. */
  readonly allowed_by: string | null;
  readonly allowed_id: string | null;
}

interface FactoryWait {
  readonly task: string | null;
  readonly minutes: number;
  readonly waited: string;
  /** The stop's reason. */
  readonly step: string;
  readonly stop_id: string;
  /** The Owner's decision. */
  readonly answer: string;
  readonly answer_id: string;
}

interface Decisions {
  readonly count: number;
  readonly ids: readonly string[];
}

export interface FactoryDeliveryFacts {
  /** `<project>/<outcome>`. */
  readonly delivery: string;
  readonly project: string | null;
  readonly tasks: readonly string[];
  readonly build_attempts: {
    readonly count: number;
    readonly runs: readonly FactoryBuildAttempt[];
  };
  /** The rounds sent back and passed, the findings of every round, and each round. */
  readonly reviews: Findings & {
    readonly sent_back: number;
    readonly passed: number;
    readonly rounds: readonly ReviewRound[];
  };
  readonly stops: readonly StopFact[];
  readonly decisions: { readonly owner: Decisions; readonly chief: Decisions };
  /** Longest first. */
  readonly waits: readonly FactoryWait[];
}

/** What the facts of every delivery asked for add up to, whether or not each one's entry fits the result. */
export interface FactoryFactsSummary {
  readonly totals: {
    readonly deliveries: number;
    readonly build_attempts: number;
    readonly reviews_sent_back: number;
    readonly reviews_passed: number;
    readonly findings: Findings;
    readonly stops: number;
    readonly decisions_by_owner: number;
    readonly decisions_by_chief: number;
  };
  /** The most build attempts one task took and the tasks that took them; null when there is no build attempt. */
  readonly most_build_attempts: {
    readonly count: number;
    readonly tasks: readonly {
      readonly delivery: string;
      readonly task: string | null;
    }[];
    readonly tasks_left_out: number;
  } | null;
  readonly longest_wait: (FactoryWait & { readonly delivery: string }) | null;
  /** Most stops first, then by reason. */
  readonly stop_reasons: readonly StopReason[];
  /** The kinds of the rule stops, most stops first, then by kind; a stop of two kinds is in both. */
  readonly stop_kinds: readonly {
    readonly kind: string;
    readonly stops: number;
  }[];
}

interface StopReason {
  readonly reason: string;
  readonly stops: number;
  readonly allowed_by_owner: number;
  readonly allowed_by_chief: number;
  readonly not_allowed: number;
}

function numberIn(e: LogEvent, name: string): number {
  const value = e.data[name];
  return typeof value === "number" ? value : 0;
}

const findingsOf = (e: LogEvent): Findings => ({
  blocking: numberIn(e, "blocking"),
  should_fix: numberIn(e, "should_fix"),
  observation: numberIn(e, "observation"),
});

function sumFindings(all: readonly Findings[]): Findings {
  const sum = (name: keyof Findings): number =>
    all.reduce((total, f) => total + f[name], 0);
  return {
    blocking: sum("blocking"),
    should_fix: sum("should_fix"),
    observation: sum("observation"),
  };
}

function kindsOf(stop: LogEvent): string[] {
  const kinds = stop.data["kinds"];
  return Array.isArray(kinds)
    ? kinds.filter((kind) => typeof kind === "string")
    : [];
}

function stopsOf(
  events: readonly LogEvent[],
  catalogue: FactoryCatalogue,
): StopFact[] {
  return taskStops(events, catalogue).map(({ event, allowed }) => {
    const count = event.data["count"];
    return {
      id: event.id,
      task: event.change,
      reason: field(event, "reason"),
      kinds: kindsOf(event),
      count: typeof count === "number" ? count : null,
      whose: field(event, "whose"),
      allowed_by: allowed ? field(allowed, "by") : null,
      allowed_id: allowed?.id ?? null,
    };
  });
}

/** The facts of one delivery, from all its events in the log's order. */
export function factoryDeliveryFacts(
  delivery: string,
  events: readonly LogEvent[],
  catalogue: FactoryCatalogue,
): FactoryDeliveryFacts {
  const runs = buildAttempts(events, catalogue).map(({ run, events }) => ({
    id: run.id,
    task: run.change,
    outcome: field(run, "outcome"),
    events,
  }));
  const rounds = events.filter(catalogue.isReview).map((e) => ({
    id: e.id,
    task: e.change,
    verdict: field(e, "verdict"),
    ...findingsOf(e),
  }));
  const decisionsBy = (by: "owner" | "chief"): Decisions => {
    const ids = decisionIds(events, catalogue, by);
    return { count: ids.length, ids };
  };
  return {
    delivery,
    project: projectName(events[0]?.rawProject ?? null),
    tasks: tasksOf(events.map((e) => e.change)),
    build_attempts: { count: runs.length, runs },
    reviews: {
      sent_back: events.filter(catalogue.isSentBackReview).length,
      passed: events.filter(catalogue.isPassedReview).length,
      ...sumFindings(rounds),
      rounds,
    },
    stops: stopsOf(events, catalogue),
    decisions: { owner: decisionsBy("owner"), chief: decisionsBy("chief") },
    waits: ownerWaits(events, catalogue)
      .map(({ stop, answer, minutes }) => ({
        task: stop.change,
        minutes,
        waited: waitedText(minutes),
        step: field(stop, "reason"),
        stop_id: stop.id,
        answer: field(answer, "decision"),
        answer_id: answer.id,
      }))
      .sort((a, b) => b.minutes - a.minutes),
  };
}

/** `values` with how many times each is there: most first, then by code point, so the order is the same everywhere. */
function tally(values: readonly string[]): [value: string, count: number][] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort(
    ([a, m], [b, n]) => n - m || (a < b ? -1 : a > b ? 1 : 0),
  );
}

function mostBuildAttempts(
  deliveries: readonly FactoryDeliveryFacts[],
): FactoryFactsSummary["most_build_attempts"] {
  const tasks = deliveries.flatMap(({ delivery, build_attempts: { runs } }) => {
    const counts = new Map<string | null, number>();
    for (const { task } of runs) counts.set(task, (counts.get(task) ?? 0) + 1);
    return [...counts].map(([task, count]) => ({ delivery, task, count }));
  });
  if (tasks.length === 0) return null;
  const count = tasks.reduce((most, t) => Math.max(most, t.count), 0);
  const most = tasks
    .filter((t) => t.count === count)
    .map(({ delivery, task }) => ({ delivery, task }));
  const shown = most.slice(0, SUMMARY_LIST_CAP);
  return { count, tasks: shown, tasks_left_out: most.length - shown.length };
}

function longestWait(
  deliveries: readonly FactoryDeliveryFacts[],
): FactoryFactsSummary["longest_wait"] {
  let longest: FactoryFactsSummary["longest_wait"] = null;
  for (const { delivery, waits } of deliveries) {
    const [wait] = waits;
    if (wait && (longest === null || wait.minutes > longest.minutes)) {
      longest = { delivery, ...wait };
    }
  }
  return longest;
}

function stopReasons(stops: readonly StopFact[]): StopReason[] {
  return tally(stops.map((s) => s.reason))
    .slice(0, SUMMARY_LIST_CAP)
    .map(([reason, count]) => {
      const allowedBy = (by: string | null): number =>
        stops.filter((s) => s.reason === reason && s.allowed_by === by).length;
      return {
        reason,
        stops: count,
        allowed_by_owner: allowedBy("owner"),
        allowed_by_chief: allowedBy("chief"),
        not_allowed: allowedBy(null),
      };
    });
}

/** What `deliveries` add up to. */
export function summariseFactory(
  deliveries: readonly FactoryDeliveryFacts[],
): FactoryFactsSummary {
  const sum = (count: (d: FactoryDeliveryFacts) => number): number =>
    deliveries.reduce((total, d) => total + count(d), 0);
  const stops = deliveries.flatMap((d) => d.stops);
  return {
    totals: {
      deliveries: deliveries.length,
      build_attempts: sum((d) => d.build_attempts.count),
      reviews_sent_back: sum((d) => d.reviews.sent_back),
      reviews_passed: sum((d) => d.reviews.passed),
      findings: sumFindings(deliveries.map((d) => d.reviews)),
      stops: stops.length,
      decisions_by_owner: sum((d) => d.decisions.owner.count),
      decisions_by_chief: sum((d) => d.decisions.chief.count),
    },
    most_build_attempts: mostBuildAttempts(deliveries),
    longest_wait: longestWait(deliveries),
    stop_reasons: stopReasons(stops),
    stop_kinds: tally(stops.flatMap((s) => s.kinds))
      .slice(0, SUMMARY_LIST_CAP)
      .map(([kind, count]) => ({ kind, stops: count })),
  };
}

/** Every event id and delivery name a result holds, for the citation check. */
export function factoryIdsIn(
  summary: FactoryFactsSummary,
  deliveries: readonly FactoryDeliveryFacts[],
): string[] {
  const wait = summary.longest_wait;
  return [
    ...(summary.most_build_attempts?.tasks ?? []).map((t) => t.delivery),
    ...(wait ? [wait.delivery, wait.stop_id, wait.answer_id] : []),
    ...deliveries.flatMap((d) => [
      d.delivery,
      ...d.build_attempts.runs.flatMap((r) => [
        r.id,
        ...r.events.map((e) => e.id),
      ]),
      ...d.reviews.rounds.map((r) => r.id),
      ...d.stops.flatMap((s) =>
        s.allowed_id === null ? [s.id] : [s.id, s.allowed_id],
      ),
      ...d.decisions.owner.ids,
      ...d.decisions.chief.ids,
      ...d.waits.flatMap((w) => [w.stop_id, w.answer_id]),
    ]),
  ];
}
