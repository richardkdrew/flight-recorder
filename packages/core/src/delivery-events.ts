// One delivery's events, and what the core counts and times from them: its build attempts and reviews, and the
// owner's answers with the stop before each. The retro and the `delivery_facts` tool both read deliveries through
// here, so there is one definition of each and the two always agree.

import * as z from "zod";

/** The columns `toLogEvent()` reads. */
export const LOG_EVENT_COLUMNS =
  "seq, julianday(time) AS jd, id, time, type, project, change, delivery, source, data";

const LogEventRow = z.object({
  seq: z.number(),
  jd: z.number(),
  id: z.string(),
  time: z.string(),
  type: z.string(),
  project: z.string().nullable(),
  change: z.string().nullable(),
  delivery: z.string().nullable(),
  source: z.string(),
  data: z.string(),
});

/** An event as the code counts it: `data` parsed, the raw project kept for placing notes, time in ms. */
export interface LogEvent {
  readonly seq: number;
  readonly ms: number;
  readonly id: string;
  readonly time: string;
  readonly type: string;
  readonly rawProject: string | null;
  readonly change: string | null;
  readonly delivery: string | null;
  readonly source: string;
  readonly data: Readonly<Record<string, unknown>>;
  /** The data as the tools give it: parsed JSON, or the text when it is not JSON. */
  readonly rawData: unknown;
}

const MS_PER_DAY = 86_400_000;

export function toLogEvent(row: unknown): LogEvent {
  const e = LogEventRow.parse(row);
  let parsed: unknown;
  try {
    parsed = JSON.parse(e.data);
  } catch {
    parsed = e.data;
  }
  const record = z.record(z.string(), z.unknown()).safeParse(parsed);
  return {
    seq: e.seq,
    // julianday() has about 10 microseconds of precision this century, so whole milliseconds are exact.
    ms: Math.round(e.jd * MS_PER_DAY),
    id: e.id,
    time: e.time,
    type: e.type,
    rawProject: e.project,
    change: e.change,
    delivery: e.delivery,
    source: e.source,
    data: record.success ? record.data : {},
    rawData: parsed,
  };
}

/** Whether `a` comes after `b` in the log's order: by time, and by `seq` for the same time. */
export const isAfter = (a: LogEvent, b: LogEvent): boolean =>
  a.ms > b.ms || (a.ms === b.ms && a.seq > b.seq);

/** The events of each delivery among `rows`, which are in the log's order; a delivery comes where its first event does. */
export function byDelivery(
  rows: readonly Record<string, unknown>[],
): Map<string, LogEvent[]> {
  const deliveries = new Map<string, LogEvent[]>();
  for (const row of rows) {
    const e = toLogEvent(row);
    if (e.delivery === null) continue;
    const events = deliveries.get(e.delivery);
    if (events) events.push(e);
    else deliveries.set(e.delivery, [e]);
  }
  return deliveries;
}

/** A data field as text: a string as it is, a number as its digits, anything else as JSON. */
export function field(e: LogEvent, name: string): string {
  const value = e.data[name];
  if (typeof value === "string") return value;
  if (value === undefined) return "(none)";
  return JSON.stringify(value);
}

// ---------------------------------------------------------------------------------------------------------
// What an event is.

/** One build attempt; orc records no other event for it. */
export const isBuildAttempt = (e: LogEvent): boolean =>
  e.type === "orc.agent.finished.v1" && e.data["agent"] === "engineering";

export const isReview = (e: LogEvent, kind: "spec" | "code"): boolean =>
  e.type === "orc.review.recorded.v1" && e.data["kind"] === kind;

export const isEscalation = (e: LogEvent): boolean =>
  e.type === "orc.run.escalated.v1";

export const isCommand = (e: LogEvent): boolean =>
  e.type === "orc.command.finished.v1";

export const isDecision = (e: LogEvent): boolean =>
  e.type === "orc.owner.decided.v1";

const isVerdict = (e: LogEvent): boolean => e.type === "orc.owner.judged.v1";

/** An answer of the owner's: a decision other than `merged`, or a judged verdict. */
export const isAnswer = (e: LogEvent): boolean =>
  isVerdict(e) || (isDecision(e) && e.data["decision"] !== "merged");

/** An answer's decision or verdict, as the log holds it. */
export const answerText = (e: LogEvent): string =>
  field(e, isVerdict(e) ? "verdict" : "decision");

// ---------------------------------------------------------------------------------------------------------
// The owner's answers.

/** One answer of the owner's, and what stopped the run before it. */
export interface OwnerAnswer {
  readonly event: LogEvent;
  /** The latest escalation since the previous answer, or else the latest finished command; null for neither. */
  readonly stop: {
    readonly kind: "escalated" | "command";
    readonly event: LogEvent;
  } | null;
  /** Whole minutes from the stop to the answer; null when there was no stop. */
  readonly waitedMinutes: number | null;
  /**
   * A verdict with no command or escalation between it and the answer before it, such as `problems` recorded
   * beside `sent back`: the owner was waited for once, not twice.
   */
  readonly besidePrevious: boolean;
}

/** The owner's answers among one delivery's events, oldest first. */
export function ownerAnswers(events: readonly LogEvent[]): OwnerAnswer[] {
  const answers: OwnerAnswer[] = [];
  let previous = -1;
  for (const [i, event] of events.entries()) {
    if (!isAnswer(event)) continue;
    const before = events.slice(0, i);
    const since = before.slice(previous + 1);
    const escalation = since.findLast(isEscalation);
    const command = before.findLast(isCommand);
    const stop = escalation
      ? ({ kind: "escalated", event: escalation } as const)
      : command
        ? ({ kind: "command", event: command } as const)
        : null;
    answers.push({
      event,
      stop,
      waitedMinutes: stop
        ? Math.floor((event.ms - stop.event.ms) / 60_000)
        : null,
      besidePrevious:
        previous >= 0 &&
        isVerdict(event) &&
        !since.some((e) => isEscalation(e) || isCommand(e)),
    });
    previous = i;
  }
  return answers;
}

/** A wait as text: `<m> min`, or `<h> h <m> min` from an hour up. */
export function waitedText(minutes: number): string {
  if (minutes < 60) return `${String(minutes)} min`;
  return `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min`;
}

// ---------------------------------------------------------------------------------------------------------
// The rows and the counts of a change's section in a retro.

/** What ended the run before one of the owner's answers. */
export type RetroStop =
  | {
      readonly kind: "escalated";
      readonly id: string;
      readonly escalation: string;
      readonly count: string;
    }
  | {
      readonly kind: "command";
      readonly id: string;
      readonly command: string;
      readonly outcome: string;
    }
  | { readonly kind: "none" };

/** One answer of the owner's: a decision other than `merged`, or a judged verdict. */
export interface RetroRow {
  readonly stop: RetroStop;
  /** The decision or verdict as the log holds it. */
  readonly answer: string;
  readonly answerId: string;
  /** Whole minutes from the stop to the answer; null when there was no stop. */
  readonly waitedMinutes: number | null;
}

export interface RetroCounts {
  readonly buildAttempts: number;
  readonly specReviews: number;
  readonly codeReviews: number;
  readonly ruleStops: number;
  readonly timeouts: number;
}

function retroStop(stop: OwnerAnswer["stop"]): RetroStop {
  switch (stop?.kind) {
    case "escalated":
      return {
        kind: "escalated",
        id: stop.event.id,
        escalation: field(stop.event, "kind"),
        count: field(stop.event, "count"),
      };
    case "command":
      return {
        kind: "command",
        id: stop.event.id,
        command: field(stop.event, "command"),
        outcome: field(stop.event, "outcome"),
      };
    case undefined:
      return { kind: "none" };
  }
}

/**
 * A row for every answer of the owner's, except that a verdict recorded with a decision, beside it and at the same
 * time, shares the decision's row as `<decision> (<verdict>)`, keeping the decision's stop, id and wait (AC77).
 */
export function rowsOf(events: readonly LogEvent[]): RetroRow[] {
  const rows: RetroRow[] = [];
  let previous: OwnerAnswer | null = null;
  for (const a of ownerAnswers(events)) {
    const last = rows.at(-1);
    if (
      last &&
      previous &&
      a.besidePrevious &&
      isDecision(previous.event) &&
      a.event.ms === previous.event.ms
    ) {
      rows[rows.length - 1] = {
        ...last,
        answer: `${last.answer} (${answerText(a.event)})`,
      };
    } else {
      rows.push({
        stop: retroStop(a.stop),
        answer: answerText(a.event),
        answerId: a.event.id,
        waitedMinutes: a.waitedMinutes,
      });
    }
    previous = a;
  }
  return rows;
}

export function countsOf(events: readonly LogEvent[]): RetroCounts {
  const count = (test: (e: LogEvent) => boolean): number =>
    events.filter(test).length;
  return {
    buildAttempts: count(isBuildAttempt),
    specReviews: count((e) => isReview(e, "spec")),
    codeReviews: count((e) => isReview(e, "code")),
    ruleStops: count((e) => isEscalation(e) && e.data["kind"] === "rules"),
    timeouts: count(
      (e) =>
        e.type === "orc.agent.finished.v1" && e.data["outcome"] === "timed out",
    ),
  };
}
