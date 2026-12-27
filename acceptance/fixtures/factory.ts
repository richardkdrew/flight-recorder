// A log shaped like the factory's own, for outcome 002: the types and the data fields are the ones the factory's
// docs/events.md lists (richardkdrew/agentic-software-factory-v3). `delivery` holds the outcome's name, `change` the
// task's issue number and `project` the project's folder. Every event is written by hand with its own time, and what
// the facts of it must be is written out beside it in EXPECTED, so no test works an answer out with code of its own.
//
// FACTORY holds four deliveries: two projects each have an outcome 001-a-plain-error, whose times overlap and which
// both have a task 12; one has two tasks whose stops overlap; and one is only Proposed. It also holds an eval's
// events, a session's and a friction note's, which belong to no delivery.

import type { Event } from "./events.ts";
import { at, hex } from "./retro.ts";

export const RECORDER_PATH = "/Users/someone/Work/flight-recorder";
export const BETA_PATH = "/Users/someone/Clients/beta-site";
export const FACTORY_PATH = "/Users/someone/Work/agentic-software-factory-v3";

/** The outcome two projects both have. */
export const SAME_OUTCOME = "001-a-plain-error";

export const A = `flight-recorder/${SAME_OUTCOME}`;
export const B = `beta-site/${SAME_OUTCOME}`;
/** Longer than 64 characters, as a real outcome's name is with its project before it. */
export const C = "agentic-software-factory-v3/002-flight-recorder-reads-the-factory-s-own-log";
export const D = "flight-recorder/002-not-started";
export const NAMES = [A, B, C, D];

export const SOURCE = "/factory";
const SESSION = "5e55".repeat(8);
const COMMIT = "c4".repeat(20);

type By = "owner" | "chief";
type Findings = readonly [blocking: number, shouldFix: number, observation: number];

/** Writes one event; its id comes from the project, the outcome and its own label. */
export function event(label: string, time: string, type: string, where: Pick<Event, "project" | "change" | "delivery">, data: Event["data"]): Event {
  return { id: hex(`factory ${label}`), time: at(time), type, ...where, source: SOURCE, data: { ...data, session: SESSION } };
}

/** The writers of one outcome's events, each taking the event's own label, its time and its task. */
export function outcome(project: string, name: string) {
  const write = (label: string, time: string, change: string | null, type: string, data: Event["data"]): Event =>
    event(`${project} ${name} ${label}`, time, type, { project, change, delivery: name }, data);
  return {
    created: (label: string, time: string) => write(label, time, null, "factory.outcome.created.v1", { by: "chief" }),
    status: (label: string, time: string, status: string, by: By) => write(label, time, null, "factory.outcome.status_changed.v1", { status, by }),
    task: (label: string, time: string, task: string) =>
      write(label, time, task, "factory.task.created.v1", { issue: Number(task), criteria: ["1", "2"], by: "chief" }),
    agent: (label: string, time: string, task: string, role: "tester" | "builder" | "reviewer", result = "succeeded") =>
      write(label, time, task, "factory.agent.finished.v2", {
        role,
        harness: "claude",
        harness_version: "2.1.0",
        model: "opus",
        exact_model: "claude-opus-5-5",
        effort: "high",
        brief: "ab".repeat(8),
        outcome: result,
        seconds: 840,
        input_tokens: 21000,
        cached_tokens: 18000,
        output_tokens: 5200,
      }),
    pushed: (label: string, time: string, task: string, role: string) =>
      write(label, time, task, "factory.task.pushed.v2", { commit: COMMIT, pr: 50, role, unfinished: false }),
    frozen: (label: string, time: string, task: string) =>
      write(label, time, task, "factory.tests.frozen.v2", { commit: COMMIT, tree: "d4".repeat(20), by: "chief", again: false }),
    checks: (label: string, time: string, task: string, failed: string[]) =>
      write(label, time, task, "factory.checks.recorded.v2", { commit: COMMIT, passed: failed.length === 0, failed }),
    review: (label: string, time: string, task: string, verdict: "pass" | "changes_requested", [blocking, shouldFix, observation]: Findings, round: number) =>
      write(label, time, task, "factory.review.recorded.v2", {
        commit: COMMIT,
        verdict,
        harness: "codex",
        same_vendor: false,
        blocking,
        should_fix: shouldFix,
        observation,
        round,
      }),
    /** A stop: `kinds` only for rule stops, as the factory leaves out a field that does not apply. */
    stopped: (label: string, time: string, task: string, reason: string, whose: By, count: number, kinds?: string[]) =>
      write(label, time, task, "factory.task.stopped.v1", { reason, ...(kinds ? { kinds } : {}), count, commit: COMMIT, whose }),
    allowed: (label: string, time: string, task: string, by: By, allowed: string[]) =>
      write(label, time, task, "factory.decision.made.v2", { decision: "allowed", by, allowed, reason: "It is what the task asks for.", commit: COMMIT, stops: "2" }),
    ranRole: (label: string, time: string, task: string, by: By, role: string) =>
      write(label, time, task, "factory.decision.made.v2", { decision: "ran role", by, role, reason: "The tests needed a correction.", commit: COMMIT }),
    keyDecision: (label: string, time: string, by: By) =>
      write(label, time, null, "factory.decision.made.v2", { decision: "key decision", by, reason: "One line on stderr is enough." }),
    command: (label: string, time: string, task: string, command: string, result: string) =>
      write(label, time, task, "factory.command.finished.v1", { command, seconds: 900, outcome: result, code: result === "succeeded" ? 0 : 1 }),
    merged: (label: string, time: string, task: string, by: By) =>
      write(label, time, task, "factory.task.merged.v2", { pr: 50, commit: COMMIT, by, reason: "The architecture holds." }),
  };
}

// ---------------------------------------------------------------------------------------------------------
// A: flight-recorder's 001, with tasks 12 and 13.

const a = outcome(RECORDER_PATH, SAME_OUTCOME);
const A_EVENTS = {
  created: a.created("created", "2026-12-01 09:00"),
  started: a.status("started", "2026-12-01 09:05", "in-progress", "owner"),
  task12: a.task("task 12", "2026-12-01 09:10", "12"),
  tester: a.agent("tester", "2026-12-01 09:30", "12", "tester"),
  frozen: a.frozen("frozen", "2026-12-01 09:31", "12"),
  // Attempt 1: its checks failed.
  run1: a.agent("run 1", "2026-12-01 10:00", "12", "builder"),
  run1Pushed: a.pushed("run 1 pushed", "2026-12-01 10:01", "12", "builder"),
  run1Checks: a.checks("run 1 checks", "2026-12-01 10:05", "12", ["make check"]),
  // Attempt 2: it timed out, and stopped for the Owner, who allowed it 95 minutes later, after a decision of the Chief's.
  run2: a.agent("run 2", "2026-12-01 10:40", "12", "builder", "timed out"),
  run2Stop: a.stopped("run 2 stop", "2026-12-01 10:45", "12", "rule stops", "owner", 2, ["dependency", "ci"]),
  chiefKey: a.keyDecision("chief's key decision", "2026-12-01 11:15", "chief"),
  run2Allowed: a.allowed("run 2 allowed", "2026-12-01 12:20", "12", "owner", ["dependency", "ci"]),
  // Attempt 3: its checks passed and its review sent it back.
  run3: a.agent("run 3", "2026-12-01 13:00", "12", "builder"),
  run3Checks: a.checks("run 3 checks", "2026-12-01 13:04", "12", []),
  run3Reviewer: a.agent("run 3 reviewer", "2026-12-01 13:19", "12", "reviewer"),
  run3Review: a.review("run 3 review", "2026-12-01 13:20", "12", "changes_requested", [2, 1, 3], 1),
  // Attempt 4: its review passed.
  run4: a.agent("run 4", "2026-12-01 14:00", "12", "builder"),
  run4Checks: a.checks("run 4 checks", "2026-12-01 14:04", "12", []),
  run4Review: a.review("run 4 review", "2026-12-01 14:20", "12", "pass", [0, 1, 0], 2),
  merged12: a.merged("merged 12", "2026-12-01 14:30", "12", "chief"),
  // Task 13. Attempt 5: the usage limit ended it.
  task13: a.task("task 13", "2026-12-02 09:00", "13"),
  run5: a.agent("run 5", "2026-12-02 09:30", "13", "builder", "usage limit"),
  // Attempt 6: a stop that is the Chief's to decide, which the Owner allowed: no wait on the Owner.
  run6: a.agent("run 6", "2026-12-02 11:00", "13", "builder"),
  run6Stop: a.stopped("run 6 stop", "2026-12-02 11:05", "13", "rule stops", "chief", 1, ["quality-settings"]),
  run6Allowed: a.allowed("run 6 allowed", "2026-12-02 11:45", "13", "owner", ["quality-settings"]),
  run6Review: a.review("run 6 review", "2026-12-02 12:10", "13", "pass", [0, 0, 2], 1),
  chiefRan: a.ranRole("chief ran the tester", "2026-12-02 12:20", "13", "chief", "tester"),
  run6Command: a.command("task run", "2026-12-02 12:21", "13", "task run", "succeeded"),
  merged13: a.merged("merged 13", "2026-12-02 12:30", "13", "chief"),
  complete: a.status("complete", "2026-12-02 13:00", "complete", "owner"),
};

// B: beta-site's 001, also with a task 12. Its Owner's decision falls between A's first stop and A's own decision.

const b = outcome(BETA_PATH, SAME_OUTCOME);
const B_EVENTS = {
  created: b.created("created", "2026-12-01 09:20"),
  task12: b.task("task 12", "2026-12-01 09:25", "12"),
  run1: b.agent("run 1", "2026-12-01 10:30", "12", "builder", "failed"),
  run1Stop: b.stopped("run 1 stop", "2026-12-01 10:35", "12", "rule stops", "owner", 1, ["data-loss"]),
  run1Allowed: b.allowed("run 1 allowed", "2026-12-01 10:55", "12", "owner", ["data-loss"]),
  run2: b.agent("run 2", "2026-12-01 11:30", "12", "builder"),
  run2Review: b.review("run 2 review", "2026-12-01 11:50", "12", "changes_requested", [1, 0, 0], 1),
  // Not allowed by anyone: the only decision on this task came before it.
  run2Stop: b.stopped("run 2 stop", "2026-12-01 11:55", "12", "repeated failure", "chief", 2),
};

// C: the factory's 002, with tasks 44 and 46 at once: 46's stop is the first, and 44's comes before its decision.

const c = outcome(FACTORY_PATH, "002-flight-recorder-reads-the-factory-s-own-log");
const C_EVENTS = {
  task44: c.task("task 44", "2026-12-03 09:00", "44"),
  task46: c.task("task 46", "2026-12-03 09:01", "46"),
  run46: c.agent("run 46", "2026-12-03 10:00", "46", "builder"),
  stop46: c.stopped("stop 46", "2026-12-03 10:05", "46", "rule stops", "chief", 1, ["test-skipped"]),
  stop44: c.stopped("stop 44", "2026-12-03 10:10", "44", "review rounds", "owner", 3),
  allowed46: c.allowed("allowed 46", "2026-12-03 10:20", "46", "chief", ["test-skipped"]),
  allowed44: c.allowed("allowed 44", "2026-12-03 10:50", "44", "owner", ["review-rounds"]),
};

// D: only Proposed.

const D_EVENTS = { created: outcome(RECORDER_PATH, "002-not-started").created("created", "2026-12-04 09:00") };

// In no delivery.

const evalAgent = (label: string, time: string, change: string | null, delivery: string | null): Event =>
  event(`eval ${label}`, time, "factory.agent.finished.v2", { project: "eval:builder", change, delivery }, {
    role: "builder",
    harness: "claude",
    harness_version: "2.1.0",
    model: "opus",
    exact_model: "claude-opus-5-5",
    effort: "high",
    brief: "ab".repeat(8),
    outcome: "succeeded",
    seconds: 300,
    input_tokens: 9000,
    cached_tokens: 4000,
    output_tokens: 900,
  });

/** An eval's events; the last two carry an outcome's name, and still belong to no delivery. */
export const EVAL_EVENTS: readonly Event[] = [
  evalAgent("run 1", "2026-12-01 08:00", null, null),
  event("eval finished", "2026-12-01 08:30", "factory.eval.finished.v2", { project: "eval:builder", change: null, delivery: null }, {
    role: "builder",
    harness: "claude",
    harness_version: "2.1.0",
    model: "opus",
    effort: "high",
    passed: 5,
    of: 6,
  }),
  evalAgent("run 2", "2026-12-01 10:50", "12", SAME_OUTCOME),
  evalAgent("run 3", "2026-12-01 10:52", "1", "001-an-eval-s-outcome"),
];

const OTHERS: readonly Event[] = [
  event("session", "2026-12-01 08:55", "factory.session.started.v1", { project: RECORDER_PATH, change: null, delivery: null }, {
    harness: "claude",
    brief: "cd".repeat(8),
    factory: "0.4.0",
    stops: "2",
  }),
  event("friction", "2026-12-02 13:10", "factory.friction.noted.v1", { project: RECORDER_PATH, change: null, delivery: null }, {
    issue: "https://github.com/richardkdrew/agentic-software-factory-v3/issues/90",
    title: "The tester waited on a network it does not have",
    by: "chief",
  }),
];

export const inLogOrder = (events: readonly Event[]): Event[] => [...events].sort((x, y) => Date.parse(x.time) - Date.parse(y.time));

export const EVENTS_OF: Readonly<Record<string, readonly Event[]>> = {
  [A]: Object.values(A_EVENTS),
  [B]: Object.values(B_EVENTS),
  [C]: Object.values(C_EVENTS),
  [D]: Object.values(D_EVENTS),
};

export const FACTORY: readonly Event[] = inLogOrder([...Object.values(EVENTS_OF).flat(), ...EVAL_EVENTS, ...OTHERS]);

// ---------------------------------------------------------------------------------------------------------
// What the facts of FACTORY are.

/** One build attempt: its outcome, the events its entry must hold in this order, and those it must not hold. */
export type ExpectedRun = { readonly id: string; readonly outcome: string; readonly holds: readonly string[]; readonly not: readonly string[] };

export type ExpectedFacts = {
  readonly project: string;
  readonly tasks: readonly string[];
  readonly runs: readonly ExpectedRun[];
  readonly reviews: {
    readonly sent_back: number;
    readonly passed: number;
    readonly blocking: number;
    readonly should_fix: number;
    readonly observation: number;
    readonly rounds: readonly { readonly id: string; readonly verdict: string; readonly blocking: number; readonly should_fix: number; readonly observation: number }[];
  };
  readonly stops: readonly {
    readonly id: string;
    readonly reason: string;
    readonly kinds: readonly string[];
    readonly whose: string;
    readonly allowed_by: string | null;
    readonly allowed_id: string | null;
  }[];
  readonly decisions: { readonly owner: readonly string[]; readonly chief: readonly string[] };
  readonly waits: readonly { readonly minutes: number; readonly stop_id: string; readonly answer_id: string }[];
};

export const EXPECTED: Readonly<Record<string, ExpectedFacts>> = {
  [A]: {
    project: "flight-recorder",
    tasks: ["12", "13"],
    runs: [
      { id: A_EVENTS.run1.id, outcome: "succeeded", holds: [A_EVENTS.run1Checks.id], not: [A_EVENTS.tester.id, A_EVENTS.run2Stop.id, B_EVENTS.run1Stop.id] },
      {
        id: A_EVENTS.run2.id,
        outcome: "timed out",
        holds: [A_EVENTS.run2Stop.id, A_EVENTS.run2Allowed.id],
        not: [A_EVENTS.run1Checks.id, B_EVENTS.run1Allowed.id, B_EVENTS.run2Review.id, B_EVENTS.run2Stop.id],
      },
      { id: A_EVENTS.run3.id, outcome: "succeeded", holds: [A_EVENTS.run3Review.id], not: [A_EVENTS.run3Checks.id, A_EVENTS.run2Allowed.id] },
      { id: A_EVENTS.run4.id, outcome: "succeeded", holds: [], not: [A_EVENTS.run4Checks.id, A_EVENTS.run3Review.id] },
      { id: A_EVENTS.run5.id, outcome: "usage limit", holds: [], not: [A_EVENTS.run6Stop.id] },
      { id: A_EVENTS.run6.id, outcome: "succeeded", holds: [A_EVENTS.run6Stop.id, A_EVENTS.run6Allowed.id], not: [] },
    ],
    reviews: {
      sent_back: 1,
      passed: 2,
      blocking: 2,
      should_fix: 2,
      observation: 5,
      rounds: [
        { id: A_EVENTS.run3Review.id, verdict: "changes_requested", blocking: 2, should_fix: 1, observation: 3 },
        { id: A_EVENTS.run4Review.id, verdict: "pass", blocking: 0, should_fix: 1, observation: 0 },
        { id: A_EVENTS.run6Review.id, verdict: "pass", blocking: 0, should_fix: 0, observation: 2 },
      ],
    },
    stops: [
      { id: A_EVENTS.run2Stop.id, reason: "rule stops", kinds: ["dependency", "ci"], whose: "owner", allowed_by: "owner", allowed_id: A_EVENTS.run2Allowed.id },
      { id: A_EVENTS.run6Stop.id, reason: "rule stops", kinds: ["quality-settings"], whose: "chief", allowed_by: "owner", allowed_id: A_EVENTS.run6Allowed.id },
    ],
    decisions: { owner: [A_EVENTS.run2Allowed.id, A_EVENTS.run6Allowed.id], chief: [A_EVENTS.chiefKey.id, A_EVENTS.chiefRan.id] },
    waits: [{ minutes: 95, stop_id: A_EVENTS.run2Stop.id, answer_id: A_EVENTS.run2Allowed.id }],
  },
  [B]: {
    project: "beta-site",
    tasks: ["12"],
    runs: [
      { id: B_EVENTS.run1.id, outcome: "failed", holds: [B_EVENTS.run1Stop.id, B_EVENTS.run1Allowed.id], not: [A_EVENTS.run2.id, A_EVENTS.run2Stop.id] },
      { id: B_EVENTS.run2.id, outcome: "succeeded", holds: [B_EVENTS.run2Review.id, B_EVENTS.run2Stop.id], not: [A_EVENTS.run2Allowed.id, A_EVENTS.run3Review.id] },
    ],
    reviews: {
      sent_back: 1,
      passed: 0,
      blocking: 1,
      should_fix: 0,
      observation: 0,
      rounds: [{ id: B_EVENTS.run2Review.id, verdict: "changes_requested", blocking: 1, should_fix: 0, observation: 0 }],
    },
    stops: [
      { id: B_EVENTS.run1Stop.id, reason: "rule stops", kinds: ["data-loss"], whose: "owner", allowed_by: "owner", allowed_id: B_EVENTS.run1Allowed.id },
      { id: B_EVENTS.run2Stop.id, reason: "repeated failure", kinds: [], whose: "chief", allowed_by: null, allowed_id: null },
    ],
    decisions: { owner: [B_EVENTS.run1Allowed.id], chief: [] },
    waits: [{ minutes: 20, stop_id: B_EVENTS.run1Stop.id, answer_id: B_EVENTS.run1Allowed.id }],
  },
  [C]: {
    project: "agentic-software-factory-v3",
    tasks: ["44", "46"],
    // What followed the run is left open: 44's stop is another task's.
    runs: [{ id: C_EVENTS.run46.id, outcome: "succeeded", holds: [C_EVENTS.stop46.id, C_EVENTS.allowed46.id], not: [] }],
    reviews: { sent_back: 0, passed: 0, blocking: 0, should_fix: 0, observation: 0, rounds: [] },
    stops: [
      { id: C_EVENTS.stop46.id, reason: "rule stops", kinds: ["test-skipped"], whose: "chief", allowed_by: "chief", allowed_id: C_EVENTS.allowed46.id },
      { id: C_EVENTS.stop44.id, reason: "review rounds", kinds: [], whose: "owner", allowed_by: "owner", allowed_id: C_EVENTS.allowed44.id },
    ],
    decisions: { owner: [C_EVENTS.allowed44.id], chief: [C_EVENTS.allowed46.id] },
    waits: [{ minutes: 40, stop_id: C_EVENTS.stop44.id, answer_id: C_EVENTS.allowed44.id }],
  },
  [D]: {
    project: "flight-recorder",
    tasks: [],
    runs: [],
    reviews: { sent_back: 0, passed: 0, blocking: 0, should_fix: 0, observation: 0, rounds: [] },
    stops: [],
    decisions: { owner: [], chief: [] },
    waits: [],
  },
};

export const EXPECTED_TOTALS = {
  deliveries: 4,
  build_attempts: 9,
  reviews_sent_back: 2,
  reviews_passed: 2,
  stops: 6,
  decisions_by_owner: 4,
  decisions_by_chief: 3,
};

// ---------------------------------------------------------------------------------------------------------
// NOISE: events the factory's catalogue does not count, on FACTORY's own deliveries, tasks and times.

/** An event of a type no longer written, whose values are all text, as the first factory code wrote them. */
const retired = (label: string, time: string, type: string, project: string, change: string | null, delivery: string | null, data: Record<string, string>): Event => ({
  ...event(`retired ${label}`, time, type, { project, change, delivery }, {}),
  data,
});

const retiredOn = (label: string, time: string, type: string, data: Record<string, string>): Event =>
  retired(label, time, type, RECORDER_PATH, "12", SAME_OUTCOME, data);

const ORC_SOURCE = "orc@" + "7".repeat(40);
const orc = (label: string, time: string, type: string, data: Event["data"], delivery: string = SAME_OUTCOME): Event => ({
  id: hex(`orc in a factory log ${label}`),
  time: at(time),
  type,
  project: RECORDER_PATH,
  change: "12",
  delivery,
  source: ORC_SOURCE,
  data,
});

/** Every type docs/events.md lists as no longer written, on delivery A and on an outcome only they name. */
export const RETIRED_EVENTS: readonly Event[] = [
  retiredOn("issue", "2026-11-30 09:00", "factory.issue.created.v1", { issue: "12" }),
  retiredOn("run", "2026-12-01 10:02", "factory.agent.finished.v1", { role: "builder", outcome: "failed", seconds: "600", harness: "claude" }),
  retiredOn("checks", "2026-12-01 10:03", "factory.checks.recorded.v1", { commit: COMMIT, passed: "False", failed: "make check" }),
  retiredOn("rule stop", "2026-12-01 10:06", "factory.rule.stopped.v1", { found: "dependency: package.json", commit: COMMIT }),
  retiredOn("decision", "2026-12-01 10:50", "factory.decision.made.v1", { decision: "allowed", by: "owner", allowed: "dependency", reason: "ok" }),
  retiredOn("pushed", "2026-12-01 10:51", "factory.task.pushed.v1", { commit: COMMIT, pr: "50" }),
  retiredOn("frozen", "2026-12-01 10:53", "factory.tests.frozen.v1", { commit: COMMIT, tree: "d4".repeat(20) }),
  retiredOn("review", "2026-12-01 13:10", "factory.review.recorded.v1", { verdict: "changes_requested", blocking: "4", should_fix: "1", observation: "0" }),
  retiredOn("linked", "2026-12-01 13:11", "factory.pull_request.linked.v1", { pr: "50" }),
  retiredOn("merged", "2026-12-01 14:31", "factory.task.merged.v1", { pr: "50", commit: COMMIT, by: "chief" }),
  retiredOn("pull request merged", "2026-12-01 14:32", "factory.pull_request.merged.v1", { pr: "50" }),
  retiredOn("criterion", "2026-12-01 14:33", "factory.criterion.checked.v1", { criterion: "1" }),
  retired("eval", "2026-12-01 08:10", "factory.eval.finished.v1", "eval:builder", null, null, { passed: "5", of: "6" }),
  retired("other run", "2026-11-30 10:00", "factory.agent.finished.v1", RECORDER_PATH, "3", "000-only-retired", { role: "builder", outcome: "succeeded" }),
  retired("other task", "2026-12-05 10:00", "factory.task.merged.v1", RECORDER_PATH, "99", SAME_OUTCOME, { pr: "9", by: "chief" }),
];

/** orc's own types, on delivery A and on a delivery of their own. */
export const ORC_EVENTS: readonly Event[] = [
  orc("run", "2026-12-01 10:10", "orc.agent.finished.v1", { agent: "engineering", outcome: "failed", seconds: 600 }),
  orc("command", "2026-12-01 10:47", "orc.command.finished.v1", { command: "run", seconds: 900, outcome: "stopped" }),
  orc("escalated", "2026-12-01 10:48", "orc.run.escalated.v1", { kind: "rules", count: 1, commit: COMMIT }),
  orc("decided", "2026-12-01 10:49", "orc.owner.decided.v1", { decision: "allowed", questions: 0, despite_review: false, commit: COMMIT }),
  orc("review", "2026-12-01 13:12", "orc.review.recorded.v1", { kind: "code", commit: COMMIT, verdict: "changes_requested", blocking: 3, should_fix: 0, observation: 0 }),
  orc("other run", "2026-11-29 10:00", "orc.agent.finished.v1", { agent: "engineering", outcome: "succeeded", seconds: 60 }, hex("orc delivery in a factory log")),
];

/** FACTORY with both kinds of noise among its events. */
export const FACTORY_WITH_NOISE: readonly Event[] = inLogOrder([...FACTORY, ...RETIRED_EVENTS, ...ORC_EVENTS]);
