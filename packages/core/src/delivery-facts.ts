// The facts the `delivery_facts` tool gives on a log of orc's (`factory-facts.ts` has the factory's): each delivery's counts and waiting times with the event ids behind
// them, and the totals over all of them, so the model never counts events itself. The field names are the tool's
// result as the model reads it.

import type { OrcCatalogue } from "./catalogue.ts";
import {
  buildAttempts,
  field,
  ownerAnswers,
  waitedText,
  type LogEvent,
} from "./delivery-events.ts";
import { projectName } from "./log.ts";

/** One engineering run, and what set it back, stopped it or decided it before the next one. */
export interface BuildAttemptFact {
  readonly id: string;
  /** The run's own outcome, as the log holds it. */
  readonly outcome: string;
  readonly events: readonly { readonly id: string; readonly what: string }[];
}

export interface EscalationFact {
  readonly id: string;
  readonly kind: string;
  readonly count: number | null;
  /** The owner's first answer after it, and that answer's event; null for both when there is none. */
  readonly answer: string | null;
  readonly answer_id: string | null;
}

/** One wait on the owner, from the stop to the answer. */
export interface WaitFact {
  readonly minutes: number;
  readonly waited: string;
  /** The escalation's kind, or the command that stopped before the answer. */
  readonly step: string;
  readonly stop_id: string;
  readonly answer: string;
  readonly answer_id: string;
}

export interface DeliveryFacts {
  readonly delivery: string;
  readonly change: string | null;
  /** The last segment of the project's folder path. */
  readonly project: string | null;
  readonly build_attempts: {
    readonly count: number;
    readonly runs: readonly BuildAttemptFact[];
  };
  /** Code reviews only, never the spec's. */
  readonly code_reviews: {
    readonly sent_back: number;
    readonly passed: number;
    readonly sent_back_ids: readonly string[];
    readonly passed_ids: readonly string[];
  };
  readonly owner_sent_back: {
    readonly count: number;
    readonly ids: readonly string[];
  };
  readonly escalations: readonly EscalationFact[];
  /** Longest first. */
  readonly waits: readonly WaitFact[];
}

/** What the facts of every delivery asked for add up to, whether or not each one's entry fits the result. */
export interface FactsSummary {
  readonly totals: {
    readonly deliveries: number;
    readonly build_attempts: number;
    readonly code_reviews_sent_back: number;
    readonly code_reviews_passed: number;
    readonly owner_sent_back: number;
    readonly escalations: number;
  };
  /** The highest count and every delivery that has it; null when there is no build attempt. */
  readonly most_build_attempts: {
    readonly count: number;
    readonly deliveries: readonly string[];
  } | null;
  readonly longest_wait:
    | (WaitFact & { readonly delivery: string; readonly change: string | null })
    | null;
  /** Most escalations first, then by kind; empty when there is none. */
  readonly escalation_kinds: readonly EscalationKind[];
  /** Each escalation counted once, by the owner's first answer after it; holds no ids, so it is never cut. */
  readonly escalation_answers: EscalationAnswers;
}

/** How the owner first answered the escalations of every delivery asked for. */
export interface EscalationAnswers {
  /** Escalations with an answer of the owner's after them. */
  readonly answered: number;
  /** Escalations with none yet. */
  readonly unanswered: number;
  /** One item per first answer: how many escalations it is the first answer after. Most first, then by answer. */
  readonly answers: readonly {
    readonly answer: string;
    readonly escalations: number;
  }[];
}

/** One kind of escalation over every delivery asked for. */
export interface EscalationKind {
  readonly kind: string;
  /** How many escalations of this kind there are, never the sum of their `count`s. */
  readonly escalations: number;
  /** Oldest first, in the log's order. */
  readonly ids: readonly string[];
  /** Only when the result had no room for all of `ids`: how many of the newest are not in it. */
  readonly ids_left_out?: number;
}

/**
 * `summary` with only the escalation ids in `kept` in `escalation_kinds`, for a result that has no room for them all.
 * A kind's `escalations` stays its whole number, and a kind that loses ids says how many with `ids_left_out`.
 */
export function keepEscalationIds(
  summary: FactsSummary,
  kept: ReadonlySet<string>,
): FactsSummary {
  return {
    ...summary,
    escalation_kinds: summary.escalation_kinds.map(
      ({ kind, escalations, ids }) => {
        const shown = ids.filter((id) => kept.has(id));
        return shown.length === escalations
          ? { kind, escalations, ids: shown }
          : {
              kind,
              escalations,
              ids: shown,
              ids_left_out: escalations - shown.length,
            };
      },
    ),
  };
}

function escalations(
  events: readonly LogEvent[],
  { answerText, isAnswer, isEscalation }: OrcCatalogue,
): EscalationFact[] {
  return events.flatMap((e, i) => {
    if (!isEscalation(e)) return [];
    const answer = events.slice(i + 1).find(isAnswer);
    const count = e.data["count"];
    return [
      {
        id: e.id,
        kind: field(e, "kind"),
        count: typeof count === "number" ? count : null,
        answer: answer ? answerText(answer) : null,
        answer_id: answer?.id ?? null,
      },
    ];
  });
}

function waits(
  events: readonly LogEvent[],
  catalogue: OrcCatalogue,
): WaitFact[] {
  return ownerAnswers(events, catalogue)
    .flatMap(({ event, stop, waitedMinutes, besidePrevious }) =>
      stop === null || waitedMinutes === null || besidePrevious
        ? []
        : [
            {
              minutes: waitedMinutes,
              waited: waitedText(waitedMinutes),
              step: field(
                stop.event,
                stop.kind === "escalated" ? "kind" : "command",
              ),
              stop_id: stop.event.id,
              answer: catalogue.answerText(event),
              answer_id: event.id,
            },
          ],
    )
    .sort((a, b) => b.minutes - a.minutes);
}

/** The facts of one delivery, from all its events in the log's order. */
export function deliveryFacts(
  delivery: string,
  events: readonly LogEvent[],
  catalogue: OrcCatalogue,
): DeliveryFacts {
  const idsOf = (test: (e: LogEvent) => boolean): string[] =>
    events.filter(test).map((e) => e.id);
  const runs = buildAttempts(events, catalogue).map(
    ({ run, events }): BuildAttemptFact => ({
      id: run.id,
      outcome: field(run, "outcome"),
      events,
    }),
  );
  const sentBack = idsOf(catalogue.isSentBackReview);
  const passed = idsOf(catalogue.isPassedReview);
  const ownerSentBack = idsOf(
    (e) => catalogue.isDecision(e) && e.data["decision"] === "sent back",
  );
  return {
    delivery,
    change: events.find((e) => e.change !== null)?.change ?? null,
    project: projectName(
      events.find((e) => e.rawProject !== null)?.rawProject ?? null,
    ),
    build_attempts: { count: runs.length, runs },
    code_reviews: {
      sent_back: sentBack.length,
      passed: passed.length,
      sent_back_ids: sentBack,
      passed_ids: passed,
    },
    owner_sent_back: { count: ownerSentBack.length, ids: ownerSentBack },
    escalations: escalations(events, catalogue),
    waits: waits(events, catalogue),
  };
}

/**
 * Each kind's escalations over `deliveries`. A delivery's entry lists its own escalations in order, but deliveries can
 * interleave, so `logOrder`, every event id of these deliveries in the log's order, puts each kind's ids oldest first.
 */
function escalationKinds(
  deliveries: readonly DeliveryFacts[],
  logOrder: readonly string[],
): EscalationKind[] {
  const position = new Map(logOrder.map((id, i) => [id, i]));
  const at = (id: string): number =>
    position.get(id) ?? Number.MAX_SAFE_INTEGER;
  const byKind = new Map<string, string[]>();
  for (const { kind, id } of deliveries.flatMap((d) => d.escalations)) {
    const ids = byKind.get(kind);
    if (ids) ids.push(id);
    else byKind.set(kind, [id]);
  }
  return [...byKind]
    .map(([kind, ids]) => ({
      kind,
      escalations: ids.length,
      ids: ids.sort((a, b) => at(a) - at(b)),
    }))
    .sort(
      (a, b) =>
        b.escalations - a.escalations ||
        // By code point, not locale, so the order is the same on every machine.
        (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0),
    );
}

/**
 * Each escalation's first answer over `deliveries`, as its entry gives it, so a later answer to the same escalation is
 * never counted and the items add up to `answered`.
 */
function escalationAnswers(
  deliveries: readonly DeliveryFacts[],
): EscalationAnswers {
  const byAnswer = new Map<string, number>();
  let unanswered = 0;
  for (const { answer } of deliveries.flatMap((d) => d.escalations)) {
    if (answer === null) unanswered++;
    else byAnswer.set(answer, (byAnswer.get(answer) ?? 0) + 1);
  }
  const answers = [...byAnswer]
    .map(([answer, escalations]) => ({ answer, escalations }))
    .sort(
      (a, b) =>
        b.escalations - a.escalations ||
        // By code point, not locale, as escalation_kinds sorts its kinds.
        (a.answer < b.answer ? -1 : a.answer > b.answer ? 1 : 0),
    );
  return {
    answered: answers.reduce((total, a) => total + a.escalations, 0),
    unanswered,
    answers,
  };
}

/** What `deliveries` add up to; `logOrder` is every event id of theirs in the log's order. */
export function summarise(
  deliveries: readonly DeliveryFacts[],
  logOrder: readonly string[],
): FactsSummary {
  const sum = (count: (d: DeliveryFacts) => number): number =>
    deliveries.reduce((total, d) => total + count(d), 0);
  const most = deliveries.reduce(
    (n, d) => Math.max(n, d.build_attempts.count),
    0,
  );
  let longest: FactsSummary["longest_wait"] = null;
  for (const { delivery, change, waits } of deliveries) {
    const [wait] = waits;
    if (wait && (longest === null || wait.minutes > longest.minutes)) {
      longest = { delivery, change, ...wait };
    }
  }
  return {
    totals: {
      deliveries: deliveries.length,
      build_attempts: sum((d) => d.build_attempts.count),
      code_reviews_sent_back: sum((d) => d.code_reviews.sent_back),
      code_reviews_passed: sum((d) => d.code_reviews.passed),
      owner_sent_back: sum((d) => d.owner_sent_back.count),
      escalations: sum((d) => d.escalations.length),
    },
    most_build_attempts:
      most === 0
        ? null
        : {
            count: most,
            deliveries: deliveries
              .filter((d) => d.build_attempts.count === most)
              .map((d) => d.delivery),
          },
    longest_wait: longest,
    escalation_kinds: escalationKinds(deliveries, logOrder),
    escalation_answers: escalationAnswers(deliveries),
  };
}

/** Every event id and delivery id a result holds, for the citation check. */
export function idsIn(
  summary: FactsSummary,
  deliveries: readonly DeliveryFacts[],
): string[] {
  const wait = summary.longest_wait;
  return [
    ...(summary.most_build_attempts?.deliveries ?? []),
    ...(wait ? [wait.delivery, wait.stop_id, wait.answer_id] : []),
    ...summary.escalation_kinds.flatMap((k) => k.ids),
    ...deliveries.flatMap((d) => [
      d.delivery,
      ...d.build_attempts.runs.flatMap((r) => [
        r.id,
        ...r.events.map((e) => e.id),
      ]),
      ...d.code_reviews.sent_back_ids,
      ...d.code_reviews.passed_ids,
      ...d.owner_sent_back.ids,
      ...d.escalations.flatMap((e) =>
        e.answer_id === null ? [e.id] : [e.id, e.answer_id],
      ),
      ...d.waits.flatMap((w) => [w.stop_id, w.answer_id]),
    ]),
  ];
}
