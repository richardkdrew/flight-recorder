// Factory logs for the retro and the proposal of outcome 002, built on fixtures/factory.ts and its EXPECTED facts.
//
// RETRO is FACTORY with two more outcomes the Owner made Complete, so the retro covers three deliveries: A and B, two
// projects' outcomes of the same name, and C. D is made Complete by the Chief alone, so it is not covered.
// RANGE holds nine small outcomes made Complete, or not, at times that tell which ones a retro covers.

import type { Event } from "./events.ts";
import { A, B, BETA_PATH, C, D, event, EVENTS_OF, FACTORY, FACTORY_PATH, inLogOrder, outcome, RECORDER_PATH, SAME_OUTCOME, SOURCE } from "./factory.ts";
import { retroReply, type Reply } from "./replies.ts";
import { at, hex } from "./retro.ts";

const nameOf = (path: string, outcomeName: string): string => `${path.slice(path.lastIndexOf("/") + 1)}/${outcomeName}`;

// ---------------------------------------------------------------------------------------------------------
// RETRO.

const bComplete = outcome(BETA_PATH, SAME_OUTCOME).status("complete", "2026-12-03 18:00", "complete", "owner");
const cComplete = outcome(FACTORY_PATH, "002-flight-recorder-reads-the-factory-s-own-log").status("complete", "2026-12-04 18:00", "complete", "owner");
const dComplete = outcome(RECORDER_PATH, "002-not-started").status("complete", "2026-12-05 18:00", "complete", "chief");

/** The deliveries the retro on RETRO covers. */
export const COVERED = [A, B, C];

export const RETRO: readonly Event[] = inLogOrder([...FACTORY, bComplete, cComplete, dComplete]);

/** Every event of each covered delivery. */
export const RETRO_EVENTS_OF: Readonly<Record<string, readonly Event[]>> = {
  [A]: EVENTS_OF[A]!,
  [B]: [...EVENTS_OF[B]!, bComplete],
  [C]: [...EVENTS_OF[C]!, cComplete],
};
export const NOT_COVERED = D;

/** How long the Owner's answer to each delivery's one stop of the Owner's took, as the retro writes a wait. */
export const WAITED: Readonly<Record<string, string>> = { [A]: "1 h 35 min", [B]: "20 min", [C]: "40 min" };

const typed = (name: string, type: string): Event => RETRO_EVENTS_OF[name]!.find((e) => e.type === type)!;
const STOPPED = "factory.task.stopped.v1";
const DECIDED = "factory.decision.made.v2";

/** Rests on both projects' 001, by their events. */
export const SPANS_TWO = { text: "002-SPANS-TWO: stops waited on the Owner", cites: [typed(A, STOPPED).id, typed(B, STOPPED).id] };
/** Rests on both projects' 001, by their names alone. */
export const SPANS_NAMES = { text: "002-SPANS-NAMES: work was sent back in both", cites: [A, B] };
/** Rests on two events of one delivery, so it does not repeat. */
export const SPANS_ONE = { text: "002-SPANS-ONE: a decision followed a stop", cites: [typed(A, STOPPED).id, typed(A, DECIDED).id, A] };
export const WENT_WELL_ITEM = { text: "002-WELL: one outcome had every stop allowed", cites: [typed(C, DECIDED).id] };

export const RETRO_ON_FACTORY: Reply = retroReply([SPANS_TWO, SPANS_NAMES, SPANS_ONE], [WENT_WELL_ITEM]);

/** A proposal that passes every check: it cites what SPANS_TWO cites and names no project, outcome, path or address. */
export const PROPOSAL = {
  title: "Tell the Owner when a task stops for them",
  problem: "Tasks stopped for a decision and waited until someone looked.",
  change: "Send a notification when a task stops for the Owner, naming the stop.",
  cites: SPANS_TWO.cites,
};

// ---------------------------------------------------------------------------------------------------------
// NOISE: what the retro reads besides the types the tools' tests cover: orc's acceptances and friction notes.

const orc = (label: string, time: string, type: string, delivery: string | null, data: Event["data"]): Event => ({
  id: hex(`orc in a factory retro ${label}`),
  time: at(time),
  type,
  project: RECORDER_PATH,
  change: delivery === null ? null : "an-orc-change",
  delivery,
  source: `orc@${"7".repeat(40)}`,
  data,
});

/** Two changes accepted on orc's catalogue, and orc's acceptance of an outcome the Owner has not made Complete. */
export const ORC_ACCEPTANCES: readonly Event[] = [
  orc("accepted 1", "2026-12-06 09:00", "orc.owner.decided.v1", hex("orc accepted 1"), { decision: "accepted" }),
  orc("accepted 2", "2026-12-06 10:00", "orc.owner.decided.v1", hex("orc accepted 2"), { decision: "accepted" }),
  orc("accepted D", "2026-12-06 11:00", "orc.owner.decided.v1", "002-not-started", { decision: "accepted" }),
];
export const ORC_NOTE = orc("note", "2026-12-02 10:00", "orc.friction.noted.v1", null, { note: "002-ORC-NOTE: orc was slow" });

// ---------------------------------------------------------------------------------------------------------
// Friction notes.

/** A note whose title holds two paths and an address, noted while B was being built. */
export const PRIVATE_NOTE = {
  ...event("private friction", "2026-12-01 11:40", "factory.friction.noted.v1", { project: BETA_PATH, change: null, delivery: null }, {
    issue: "https://github.com/richardkdrew/agentic-software-factory-v3/issues/91",
    title: "002-NOTE: stuck on /Users/someone/Clients/beta-site/a.ts (and ~/notes.md), mail a.b@example.com",
    by: "owner",
  }),
  source: SOURCE,
};
export const FILTERED_TITLE = "002-NOTE: stuck on [path] (and [path]), mail [email address]";
/** The note FACTORY holds, whose title holds nothing private. */
export const PLAIN_NOTE = FACTORY.find((e) => e.type === "factory.friction.noted.v1")!;

// ---------------------------------------------------------------------------------------------------------
// RANGE.

const PATHS = [RECORDER_PATH, BETA_PATH, FACTORY_PATH];
type Status = readonly [time: string, status: string, by: "owner" | "chief"];

/** One outcome with two tasks, a builder run of each, and the changes of its status. */
function small(number: number, day: string, statuses: readonly Status[]) {
  const path = PATHS[number % PATHS.length]!;
  const name = `${String(number).padStart(3, "0")}-small-outcome`;
  const write = outcome(path, name);
  const task = number * 10;
  return {
    name: nameOf(path, name),
    events: [
      write.created("created", `${day} 08:00`),
      write.agent("first task", `${day} 08:10`, String(task), "builder"),
      write.agent("second task", `${day} 08:20`, String(task + 1), "builder"),
      ...statuses.map(([time, status, by], i) => write.status(`status ${String(i)}`, time, status, by)),
    ],
  };
}

const complete = (time: string): Status => [time, "complete", "owner"];

export const SMALL = {
  // Made Complete first of all, reopened, and made Complete again last.
  again: small(1, "2026-10-01", [complete("2026-10-01 09:00"), ["2026-10-20 09:00", "in-progress", "owner"], complete("2026-10-25 12:00")]),
  first: small(2, "2026-10-02", [complete("2026-10-02 12:00")]),
  second: small(3, "2026-10-03", [complete("2026-10-03 12:00")]),
  // Either side of the start of 2026-10-09 in UTC.
  before: small(4, "2026-10-04", [complete("2026-10-08 23:59:59")]),
  start: small(5, "2026-10-05", [complete("2026-10-09 00:00:00")]),
  later: small(6, "2026-10-06", [complete("2026-10-12 12:00")]),
  // Never made Complete by the Owner, though their events are the latest.
  byChief: small(7, "2026-10-26", [["2026-10-26 12:00", "complete", "chief"]]),
  inProgress: small(8, "2026-10-27", [["2026-10-27 12:00", "in-progress", "owner"]]),
  noStatus: small(9, "2026-10-28", []),
} as const;

export const RANGE: readonly Event[] = inLogOrder(Object.values(SMALL).flatMap((s) => s.events));

/** `count` outcomes, one made Complete each day from 2026-10-01, oldest first. */
export function manyComplete(count: number): { events: Event[]; names: string[] } {
  const all = Array.from({ length: count }, (_, i) => {
    const day = `2026-10-${String(i + 1).padStart(2, "0")}`;
    return small(i + 1, day, [complete(`${day} 12:00`)]);
  });
  return { events: inLogOrder(all.flatMap((s) => s.events)), names: all.map((s) => s.name) };
}
