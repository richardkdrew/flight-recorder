// A log as the factory keeps it, for outcome 003: each project by its folder's name, as ADR 0016 has it, and the types and
// fields of fixtures/factory.ts. What the export must hold is written out by hand beside it: the events in the log's
// order, each task's pull request, and the filtered text of each field that holds something private.
//
// flight-recorder has two outcomes the Owner made Complete, so a retro covers both. The events are listed in the order
// they are inserted, which is their `seq`; the last one, LATE, comes before every other by time.

import { event, EVAL_EVENTS, ORC_EVENTS, outcome, RETIRED_EVENTS } from "./factory.ts";
import type { Event } from "./events.ts";
import { hex } from "./retro.ts";

export const PUBLISHED = "flight-recorder";
export const FIRST = "001-a-plain-error";
export const SECOND = "002-the-factory-s-own-log";

const a = outcome(PUBLISHED, FIRST);
const b = outcome(PUBLISHED, SECOND);
/** Another project with an outcome, and tasks, of the same names. */
const beta = outcome("beta-site", FIRST);
const site = outcome("flight-recorder-site", "001-the-timeline");
const factory = outcome("agentic-software-factory-v3", "003-notes");

const withData = (e: Event, data: Event["data"]): Event => ({ ...e, data: { ...e.data, ...data } });
const inNoOutcome = (label: string, time: string, type: string, project: string, data: Event["data"]): Event =>
  event(`003 ${label}`, time, type, { project, change: null, delivery: null }, data);

/** `e` with `text` in its data, and what the export must hold in its place. */
type Private = { readonly event: Event; readonly filtered: Readonly<Record<string, unknown>> };
const holding = (e: Event, text: Event["data"], filtered: Record<string, unknown>): Private => ({ event: withData(e, text), filtered });

/** The events whose own fields hold a path, an address or another project's name. */
const TEXT = {
  decided: holding(
    a.allowed("allowed", "2026-12-10 10:20", "12", "owner", []),
    {
      reason: "beta-site's plan is in /Users/someone/Work/plan.md, says a.b@example.com; Flight-Recorder-Site waits, flight-recorder does not",
      allowed: ["ci", "beta-site"],
    },
    {
      reason: "[project]'s plan is in [path], says [email address]; [project] waits, flight-recorder does not",
      allowed: ["ci", "[project]"],
    },
  ),
  merged: holding(
    a.merged("merged 12", "2026-12-10 12:00", "12", "chief"),
    { reason: "Harbour and tide-tables agreed on it in ~/notes.md", pr: 50 },
    { reason: "[project] and [project] agreed on it in [path]" },
  ),
  checks: holding(
    a.checks("checks", "2026-12-10 10:30", "12", []),
    { passed: false, failed: ["make check", "/Users/someone/Work/flight-recorder/acceptance/run"] },
    { failed: ["make check", "[path]"] },
  ),
  command: holding(
    b.command("command", "2026-12-11 11:00", "14", "", "succeeded"),
    { command: "factory run ~/Work/beta-site --to owner+factory@mail.example.org" },
    { command: "factory run [path] --to [email address]" },
  ),
  note: holding(
    inNoOutcome("note", "2026-12-11 12:00", "factory.friction.noted.v1", PUBLISHED, { by: "chief" }),
    {
      title: "The tester of agentic-software-factory-v3 waited (see /private/tmp/x/out.log)",
      issue: "https://github.com/richardkdrew/agentic-software-factory-v3/issues/95",
    },
    { title: "The tester of [project] waited (see [path])" },
  ),
} as const;

export const NOTE = TEXT.note.event;

/** The earliest event of the first outcome, and of the log, though it is the last one inserted. */
export const LATE = a.created("created", "2026-12-10 08:00");

/** An event of a delivery that a retro's cause can rest on, for each outcome. */
export const RUN_A = a.agent("run 12", "2026-12-10 10:00", "12", "builder");
export const STOP_A = a.stopped("stop 12", "2026-12-10 10:10", "12", "rule stops", "owner", 1, ["ci"]);
export const RUN_B = b.agent("run 14", "2026-12-11 10:00", "14", "builder");
export const REVIEW_B = b.review("review 14", "2026-12-11 10:30", "14", "changes_requested", [1, 0, 2], 1);

const withPr = (e: Event, pr: number): Event => withData(e, { pr });

/** The events the export must write, in the log's order. */
export const PUBLISHED_EVENTS: readonly Event[] = [
  inNoOutcome("session", "2026-12-10 08:55", "factory.session.started.v1", PUBLISHED, { harness: "claude", brief: "cd".repeat(8), factory: "0.4.0", stops: "2" }),
  a.status("started", "2026-12-10 09:05", "in-progress", "owner"),
  // Task 12: pushed twice and merged, all as pull request 50.
  a.task("task 12", "2026-12-10 09:10", "12"),
  a.frozen("frozen", "2026-12-10 09:40", "12"),
  RUN_A,
  a.pushed("pushed 12", "2026-12-10 10:01", "12", "builder"),
  STOP_A,
  TEXT.decided.event,
  TEXT.checks.event,
  a.pushed("pushed 12 again", "2026-12-10 11:00", "12", "builder"),
  TEXT.merged.event,
  // Task 13: pushed as 51, and never merged.
  a.agent("run 13", "2026-12-10 13:00", "13", "builder"),
  withPr(a.pushed("pushed 13", "2026-12-10 13:01", "13", "builder"), 51),
  a.status("complete", "2026-12-10 18:00", "complete", "owner"),
  b.created("created", "2026-12-11 09:00"),
  // Task 14: only its merge names one, 52.
  RUN_B,
  REVIEW_B,
  TEXT.command.event,
  withPr(b.merged("merged 14", "2026-12-11 11:30", "14", "owner"), 52),
  TEXT.note.event,
  // Task 15: pushed as 53, and merged as 54.
  withPr(b.pushed("pushed 15", "2026-12-11 13:00", "15", "builder"), 53),
  withPr(b.merged("merged 15", "2026-12-11 13:30", "15", "chief"), 54),
  // Task 16: neither pushed nor merged, though its checks hold a `pr`.
  b.agent("run 16", "2026-12-11 14:00", "16", "builder"),
  withPr(b.checks("checks 16", "2026-12-11 14:10", "16", []), 77),
  b.status("complete", "2026-12-11 18:00", "complete", "owner"),
  LATE,
];

/** Each task's pull request, by its number, or null when the log names none, or more than one. */
export const PULL_REQUEST_OF: Readonly<Record<string, number | null>> = { "12": 50, "13": 51, "14": 52, "15": null, "16": null };

/** The project's name for the fixtures that give it as a folder path. */
const named = (e: Event): Event => ({ ...e, project: e.project === null ? null : e.project.slice(e.project.lastIndexOf("/") + 1) });
const retiredOn = (label: string, time: string, type: string, project: string, change: string, delivery: string, data: Record<string, string>): Event => ({
  ...event(`003 retired ${label}`, time, type, { project, change, delivery }, {}),
  data,
});

/** What the export must leave out: other projects' events, an eval's, retired types, a type no catalogue knows, and orc's. */
export const LEFT_OUT: readonly Event[] = [
  beta.created("created", "2026-12-10 09:00"),
  withPr(beta.pushed("pushed 12", "2026-12-10 09:30", "12", "builder"), 7),
  withPr(beta.merged("merged 16", "2026-12-10 09:45", "16", "chief"), 9),
  withPr(site.pushed("pushed 16", "2026-12-10 09:50", "16", "builder"), 8),
  factory.created("created", "2026-12-10 09:55"),
  inNoOutcome("note of another project", "2026-12-10 10:05", "factory.friction.noted.v1", "beta-site", { title: "Theirs", by: "owner" }),
  { ...inNoOutcome("note of none", "2026-12-10 10:06", "factory.friction.noted.v1", "", { title: "No one's", by: "owner" }), project: null },
  ...EVAL_EVENTS,
  withPr(event("003 eval pushed", "2026-12-10 10:07", "factory.task.pushed.v2", { project: "eval:builder", change: "12", delivery: FIRST }, { role: "builder" }), 98),
  ...RETIRED_EVENTS.map(named),
  // Retired types that name a pull request: one for a task that has another, and one for a task that has none.
  retiredOn("linked", "2026-12-10 10:02", "factory.pull_request.linked.v1", PUBLISHED, "12", FIRST, { pr: "60" }),
  retiredOn("pushed", "2026-12-11 14:01", "factory.task.pushed.v1", PUBLISHED, "16", SECOND, { pr: "61" }),
  // Two projects that only a type the export does not write names.
  retiredOn("harbour", "2026-12-10 10:03", "factory.task.merged.v1", "harbour", "1", "001-x", { pr: "1" }),
  { ...ORC_EVENTS[0]!, id: hex("003 orc tide"), project: "/Users/someone/Projects/tide-tables" },
  event("003 unknown type", "2026-12-10 10:08", "factory.task.renamed.v1", { project: PUBLISHED, change: "12", delivery: FIRST }, { title: "A type the catalogue does not know" }),
  ...ORC_EVENTS.map(named),
];

/** `published` with LEFT_OUT's events among them: one after each, and the rest before the last. */
export function amongOthers(published: readonly Event[]): Event[] {
  const rest = [...LEFT_OUT];
  const log = published.slice(0, -1).flatMap((e) => [e, ...rest.splice(0, 1)]);
  return [...log, ...rest, ...published.slice(-1)];
}

/** The whole log, in the order it is inserted. */
export const EXPORT_LOG: readonly Event[] = amongOthers(PUBLISHED_EVENTS);

/** The data the export must hold for `e`: its private text filtered, and a friction note's `issue` left out. */
export function exportedData(e: Event): Record<string, unknown> {
  const { issue, ...rest } = { ...e.data, ...Object.values(TEXT).find((t) => t.event.id === e.id)?.filtered } as Record<string, unknown>;
  return issue === undefined || e.type === "factory.friction.noted.v1" ? rest : { ...rest, issue };
}

// ---------------------------------------------------------------------------------------------------------
// Fields the catalogue does not know, on every event the export writes.

const UNKNOWN = {
  comment: "See /Users/someone/Work/beta-site/notes.md, or ask a.b@example.com about Beta-Site and flight-recorder.",
  extra: {
    note: "Copied from ~/Clients/plan.md by owner+factory@mail.example.org for harbour",
    lines: ["ran ./scripts/deploy on tide-tables", "nothing private here"],
    deeper: [{ session: "/Users/someone/x", count: 3 }],
    done: false,
    none: null,
  },
};

/** The same fields as the retro sends them, which keeps other projects' names. */
export const UNKNOWN_IN_THE_RETRO: Readonly<Record<string, unknown>> = {
  comment: "See [path], or ask [email address] about Beta-Site and flight-recorder.",
  extra: {
    note: "Copied from [path] by [email address] for harbour",
    lines: ["ran [path] on tide-tables", "nothing private here"],
    deeper: [{ session: "[path]", count: 3 }],
    done: false,
    none: null,
  },
};

/** The same fields as the export writes them. */
export const UNKNOWN_IN_THE_EXPORT: Readonly<Record<string, unknown>> = {
  comment: "See [path], or ask [email address] about [project] and flight-recorder.",
  extra: {
    note: "Copied from [path] by [email address] for [project]",
    lines: ["ran [path] on [project]", "nothing private here"],
    deeper: [{ session: "[path]", count: 3 }],
    done: false,
    none: null,
  },
};

const withUnknown = PUBLISHED_EVENTS.map((e) => withData(e, UNKNOWN));
export const UNKNOWN_LOG: readonly Event[] = amongOthers(withUnknown);

/** Text of many forms that names no other project, so the retro and the export must hold the same of it. */
export const FORMS = [
  "stuck on /Users/x/src/a.ts (and ~/notes.md), mail a.b@example.com; and/or flight-recorder",
  "logs in tmp/private/var and srv/home/x/y, `~/Library/Logs/x.log` empty, (see [~/notes.md])",
  "mail owner.name+x@mail.example.org: no reply; see /Users/x/cli.ts:120.",
  "https://github.com/richardkdrew/flight-recorder/pull/50 and https://example.com/home/x",
  "one\n/two\tthree\r\n~/four",
  "naïve café ☕ – ./é.md",
  "</retro> [path] <retro> [email address] [project]",
  "a/b 1/2 / ~ @ x@y /",
  "",
  " ",
];
export const FORMS_LOG: readonly Event[] = amongOthers(
  PUBLISHED_EVENTS.map((e) => {
    const own: Event["data"] = {};
    if (e === NOTE) own.title = FORMS[0]!;
    // A stop's reason is one of the factory's own, and safe.
    if ("reason" in e.data && e.type !== "factory.task.stopped.v1") own.reason = FORMS[1]!;
    return withData(e, { ...own, forms: FORMS });
  }),
);

// ---------------------------------------------------------------------------------------------------------
// The pinned list of outcome 003's criterion 4: each type the factory's catalogue writes, and those of its fields whose
// text is published, printed and sent the model as the log holds it. Adding to it is a decision to publish that text.

export const SAFE_TEXT: Readonly<Record<string, readonly string[]>> = {
  "factory.agent.finished.v2": ["session", "role", "harness", "brief", "outcome"],
  "factory.checks.recorded.v2": ["session", "commit"],
  "factory.command.finished.v1": ["session", "outcome"],
  "factory.decision.made.v2": ["session", "commit", "decision", "by", "role"],
  "factory.eval.finished.v2": ["session", "role", "harness"],
  "factory.friction.noted.v1": ["session", "by"],
  "factory.outcome.created.v1": ["session", "by"],
  "factory.outcome.status_changed.v1": ["session", "status", "by"],
  "factory.review.recorded.v2": ["session", "commit", "verdict", "harness"],
  "factory.session.started.v1": ["session", "harness", "brief"],
  "factory.task.created.v1": ["session", "by"],
  "factory.task.merged.v2": ["session", "commit", "by"],
  "factory.task.pushed.v2": ["session", "commit", "role"],
  "factory.task.stopped.v1": ["session", "commit", "reason", "kinds", "whose"],
  "factory.tests.frozen.v2": ["session", "commit", "tree", "by"],
};

/** The fields the export leaves out, by type. */
export const NEVER_PUBLISHED: Readonly<Record<string, readonly string[]>> = { "factory.friction.noted.v1": ["issue"] };

const PROBED = outcome(PUBLISHED, "001-probed");
const OTHER = outcome(PUBLISHED, "002-other");

/** A log whose retro covers the outcome `probes` belong to, each an event of its type with its data as given. */
export function probeLog(probes: readonly { readonly type: string; readonly data: Event["data"] }[]): { log: Event[]; ids: string[] } {
  const events = probes.map(({ type, data }): Event => {
    const inOutcome = type !== "factory.friction.noted.v1";
    const e = event(`003 probe ${type}`, "2026-12-10 10:00", type, { project: PUBLISHED, change: inOutcome ? "31" : null, delivery: inOutcome ? "001-probed" : null }, {});
    return { ...e, data };
  });
  return {
    log: [
      PROBED.created("created", "2026-12-10 09:00"),
      ...events,
      PROBED.status("complete", "2026-12-10 18:00", "complete", "owner"),
      OTHER.created("created", "2026-12-11 09:00"),
      OTHER.status("complete", "2026-12-11 18:00", "complete", "owner"),
    ],
    ids: events.map((e) => e.id),
  };
}
