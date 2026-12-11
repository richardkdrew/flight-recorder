// Logs for the counted-answers acceptance tests (docs/specs/counted-answers.md), shaped like orc's. Every event's
// id is kept as it is made, so a test can say which events it expects without reading them back.
//
// COUNTED is the log of AC60: at least 353 events in 9 deliveries, whose times overlap. BIG has more than 100 events
// and 13 build attempts; OLD was merged before orc had an accept step; QUIET is still in progress.
// LARGE is the log of AC61: 160 deliveries, whose facts are far over one result's cap.

import type { Event } from "./events.ts";
import { ALPHA_PATH, BETA_PATH, GAMMA_PATH, friction, hex } from "./retro.ts";
import { V2 } from "./events.ts";

export { ALPHA_PATH, BETA_PATH, GAMMA_PATH };

const COMMIT = "c9".repeat(20);

const iso = (ms: number): string => new Date(ms).toISOString().replace(/\.\d+Z$/, "+00:00");

/**
 * One delivery, written as its events happen: each call adds an event `gap` minutes after the one before it and
 * returns the event's id. `start` is "YYYY-MM-DD HH:MM", in UTC.
 */
export function script(change: string, project: string, start: string) {
  const id = hex(`counted delivery ${change}`);
  const events: Event[] = [];
  let ms = Date.parse(`${start.replace(" ", "T")}:00Z`);
  const add = (gap: number, type: string, data: Record<string, unknown>): string => {
    ms += Math.round(gap * 60_000);
    const eventId = hex(`counted ${change} ${String(events.length)}`);
    events.push({ id: eventId, time: iso(ms), type, project, change, delivery: id, source: V2, data });
    return eventId;
  };
  const agent = (gap: number, name: string, outcome = "succeeded"): string =>
    add(gap, "orc.agent.finished.v1", {
      agent: name,
      harness: "claude",
      model: "claude-opus-5-5",
      models: ["claude-opus-5-5"],
      effort: "high",
      brief: "ab".repeat(8),
      seconds: 600,
      outcome,
      input_tokens: 1000,
      cached_tokens: 200,
      output_tokens: 300,
      cost_usd: 0.5,
    });
  const review = (gap: number, kind: "spec" | "code", verdict: "pass" | "changes_requested"): string =>
    add(gap, "orc.review.recorded.v1", { kind, commit: COMMIT, verdict, blocking: verdict === "pass" ? 0 : 1, should_fix: 1, observation: 0 });
  const checks = (gap: number, passed: unknown, failed: unknown): string =>
    add(gap, "orc.checks.recorded.v1", { commit: COMMIT, where: "CI", passed, failed });
  return {
    id,
    change,
    project,
    events,
    agent,
    engineering: (gap: number, outcome = "succeeded"): string => agent(gap, "engineering", outcome),
    specReview: (gap: number, verdict: "pass" | "changes_requested"): string => review(gap, "spec", verdict),
    codeSentBack: (gap: number): string => review(gap, "code", "changes_requested"),
    codePassed: (gap: number): string => review(gap, "code", "pass"),
    checksPassed: (gap: number): string => checks(gap, true, []),
    checksFailed: (gap: number): string => checks(gap, false, ["make check"]),
    /** Checks in the synthetic data set's form: counts, of which some failed or none did. */
    checksCounted: (gap: number, failed: number): string => checks(gap, 20, failed),
    command: (gap: number, command: string, outcome: "succeeded" | "stopped" = "succeeded"): string =>
      add(gap, "orc.command.finished.v1", { command, seconds: 900, outcome }),
    escalated: (gap: number, kind: string, count: number): string => add(gap, "orc.run.escalated.v1", { kind, count, commit: COMMIT }),
    decided: (gap: number, decision: string): string =>
      add(gap, "orc.owner.decided.v1", { decision, questions: 0, despite_review: false, commit: COMMIT, reviewed_commit: COMMIT, version: "1" }),
    judged: (gap: number, verdict: "works" | "problems"): string => add(gap, "orc.owner.judged.v1", { verdict, commit: COMMIT }),
    deployed: (gap: number): string => add(gap, "orc.deploy.finished.v1", { environment: "preview", commit: COMMIT, outcome: "succeeded", seconds: 60 }),
  };
}

export type Script = ReturnType<typeof script>;

/** The events in the order the log holds them: by time, and for the same time in the order given. */
export const inLogOrder = (events: readonly Event[]): Event[] =>
  [...events].sort((a, b) => Date.parse(a.time) - Date.parse(b.time));

// ---------------------------------------------------------------------------------------------------------
// BIG: more than 100 events and 13 build attempts. Its first six attempts are the cases of AC62.

export const BIG = script("big-change", ALPHA_PATH, "2026-11-02 08:00");

BIG.agent(0, "design");
BIG.specReview(10, "changes_requested");
BIG.command(0, "spec-new");
BIG.decided(45, "answered");
BIG.agent(20, "design");
BIG.specReview(9, "pass");
BIG.command(1, "spec-revise");
BIG.decided(75, "approved");
BIG.command(1, "spec-approve");
BIG.agent(40, "test");

/** A failed check, and a stopped run the owner answered, before the first engineering run. */
const beforeFirstRun = {
  checks: BIG.checksFailed(3),
  stopped: BIG.command(0, "run", "stopped"),
  corrected: BIG.decided(21, "corrected tests"),
};

// Attempt 1: its checks failed, recorded at the same second as the run.
const run1 = BIG.engineering(60);
const run1Checks = BIG.checksFailed(0);

// Attempt 2: the run itself failed, and a stopped command and a code review sent back follow it.
const run2 = BIG.engineering(55, "failed");
const run2Stopped = BIG.command(2, "send-back", "stopped");
const run2Review = BIG.codeSentBack(6);

// Attempt 3: an escalation, allowed past review, and sent back, with the verdict `problems` beside it.
const run3 = BIG.engineering(48);
BIG.checksPassed(5);
const run3Review = BIG.codeSentBack(12);
const run3Escalated = BIG.escalated(0, "review rounds", 3);
const run3Stopped = BIG.command(0, "run", "stopped");
const run3Allowed = BIG.decided(193, "allowed past review");
const run3Allow = BIG.command(2, "allow");
BIG.deployed(4);
const run3SentBack = BIG.decided(304, "sent back");
const run3Problems = BIG.judged(0, "problems");
const run3SendBack = BIG.command(1, "send-back");

// Attempt 4: a test run between two engineering runs, with two failed checks, corrected tests and a stopped send-back.
const run4 = BIG.engineering(33);
const run4Test = BIG.agent(15, "test");
const run4Checks1 = BIG.checksFailed(3);
const run4Checks2 = BIG.checksFailed(7);
const run4Corrected = BIG.decided(18, "corrected tests");
const run4Stopped = BIG.command(1, "send-back", "stopped");

// Attempt 5 timed out, and nothing set it back before attempt 6.
const run5 = BIG.engineering(30, "timed out");

// Attempt 6: the attempts ran out; its checks are in the synthetic data set's form.
const run6 = BIG.engineering(28, "failed");
BIG.checksCounted(2, 0);
const run6Checks = BIG.checksCounted(2, 2);
const run6Escalated = BIG.escalated(1, "build attempts", 3);
const run6Stopped = BIG.command(0, "run", "stopped");
const run6SentBack = BIG.decided(1670, "sent back");
BIG.command(1, "send-back");

// Attempts 7 to 13: a full round each, until the owner accepts.
for (let i = 0; i < 7; i++) {
  BIG.agent(20, "test");
  BIG.checksPassed(1);
  BIG.engineering(40 + i);
  BIG.checksPassed(6);
  BIG.agent(9, "code-review");
  if (i % 2 === 0) BIG.codeSentBack(0);
  else BIG.codePassed(0);
  BIG.command(1, "run");
  BIG.deployed(3);
  BIG.decided(61 + i * 17, i < 6 ? "sent back" : "accepted");
  BIG.command(2, i < 6 ? "send-back" : "accept");
}

/** The attempts of BIG the spec names, each with exactly the events it must show, in order. */
export const BIG_RUNS = {
  first: { id: run1, outcome: "succeeded", events: [{ id: run1Checks, what: "checks failed" }] },
  failed: {
    id: run2,
    outcome: "failed",
    events: [
      { id: run2Stopped, what: "stopped: send-back" },
      { id: run2Review, what: "code review sent back" },
    ],
  },
  escalated: {
    id: run3,
    outcome: "succeeded",
    events: [
      { id: run3Review, what: "code review sent back" },
      { id: run3Escalated, what: "escalated: review rounds" },
      { id: run3Stopped, what: "stopped: run" },
      { id: run3Allowed, what: "owner: allowed past review" },
      { id: run3SentBack, what: "owner: sent back" },
    ],
  },
  testRunBetween: {
    id: run4,
    outcome: "succeeded",
    events: [
      { id: run4Checks1, what: "checks failed" },
      { id: run4Checks2, what: "checks failed" },
      { id: run4Corrected, what: "owner: corrected tests" },
      { id: run4Stopped, what: "stopped: send-back" },
    ],
  },
  nothing: { id: run5, outcome: "timed out", events: [] },
  attemptsRanOut: {
    id: run6,
    outcome: "failed",
    events: [
      { id: run6Checks, what: "checks failed" },
      { id: run6Escalated, what: "escalated: build attempts" },
      { id: run6Stopped, what: "stopped: run" },
      { id: run6SentBack, what: "owner: sent back" },
    ],
  },
} as const;

export const BEFORE_FIRST_RUN = beforeFirstRun;
export const TEST_RUN = run4Test;

/** The stretch of BIG where the owner sends a change back and the verdict `problems` is recorded beside it. */
export const SENT_BACK_WITH_PROBLEMS = { command: run3Allow, sentBack: run3SentBack, problems: run3Problems, after: run3SendBack };

/** The longest wait of the whole log: 27 h 50 min, from attempt 6's escalation to the owner sending the change back. */
export const LONGEST_WAIT = {
  minutes: 1670,
  waited: "27 h 50 min",
  step: "build attempts",
  stop_id: run6Escalated,
  answer: "sent back",
  answer_id: run6SentBack,
};

// ---------------------------------------------------------------------------------------------------------
// OLD: merged before orc had an accept step, then judged `problems`. `merged` is never an answer.

export const OLD = script("old-change", BETA_PATH, "2026-10-20 09:00");

OLD.agent(0, "design");
OLD.command(1, "spec-new");
const oldApproved = OLD.decided(90.98, "approved");
OLD.command(1, "spec-approve");
OLD.agent(30, "test");
const oldRun = OLD.engineering(60);
OLD.checksPassed(4);
const oldReview = OLD.codePassed(11);
const oldEscalated = OLD.escalated(0, "review rounds", 2);
const oldStopped = OLD.command(0, "run", "stopped");
const oldMerged = OLD.decided(5, "merged");
OLD.command(1, "merge");
const oldProblems = OLD.judged(1500, "problems");

export const OLD_RUN = {
  id: oldRun,
  outcome: "succeeded",
  events: [
    { id: oldReview, what: "code review passed" },
    { id: oldEscalated, what: "escalated: review rounds" },
    { id: oldStopped, what: "stopped: run" },
    { id: oldMerged, what: "owner: merged" },
  ],
};

export const OLD_ESCALATIONS = [{ id: oldEscalated, kind: "review rounds", count: 2, answer: "problems", answer_id: oldProblems }];

export const OLD_WAITS = [
  { minutes: 1506, waited: "25 h 6 min", step: "review rounds", stop_id: oldEscalated, answer: "problems", answer_id: oldProblems },
  { minutes: 90, waited: "1 h 30 min", step: "spec-new", stop_id: OLD.events[1]!.id, answer: "approved", answer_id: oldApproved },
];

// ---------------------------------------------------------------------------------------------------------
// QUIET: still in progress. Its first event is an answer with nothing before it, which is no wait; two escalations
// come before one answer; and its last escalation has no answer.

export const QUIET = script("quiet-change", GAMMA_PATH, "2026-11-09 07:00");

QUIET.decided(0, "answered");
const quietSpec = QUIET.command(5, "spec-new");
const quietApproved = QUIET.decided(59 + 59 / 60, "approved");
QUIET.command(0.5, "spec-approve");
QUIET.agent(20, "test");
QUIET.engineering(50);
const quietRules = QUIET.escalated(1, "rules", 1);
const quietFrozen = QUIET.escalated(0.5, "frozen tests", 2);
QUIET.command(0.5, "run", "stopped");
const quietAllowed = QUIET.decided(59.5, "allowed");
QUIET.command(1, "allow");
QUIET.engineering(35, "failed");
const quietAttempts = QUIET.escalated(3, "build attempts", 3);
QUIET.command(0, "run", "stopped");

export const QUIET_ESCALATIONS = [
  { id: quietRules, kind: "rules", count: 1, answer: "allowed", answer_id: quietAllowed },
  { id: quietFrozen, kind: "frozen tests", count: 2, answer: "allowed", answer_id: quietAllowed },
  { id: quietAttempts, kind: "build attempts", count: 3, answer: null, answer_id: null },
];

export const QUIET_WAITS = [
  { minutes: 60, waited: "1 h 0 min", step: "frozen tests", stop_id: quietFrozen, answer: "allowed", answer_id: quietAllowed },
  { minutes: 59, waited: "59 min", step: "spec-new", stop_id: quietSpec, answer: "approved", answer_id: quietApproved },
];

// ---------------------------------------------------------------------------------------------------------
// Six ordinary accepted changes, in the same weeks as BIG.

function ordinary(i: number): Script {
  const s = script(`ordinary-${String(i)}`, i % 2 === 0 ? ALPHA_PATH : BETA_PATH, `2026-11-0${String(i + 1)} 1${String(i)}:30`);
  s.agent(0, "design");
  s.agent(15, "spec-review");
  s.specReview(0, i % 3 === 0 ? "changes_requested" : "pass");
  s.command(1, "spec-new");
  s.decided(30 + i * 7, "approved");
  s.command(1, "spec-approve");
  s.agent(25, "test");
  s.checksFailed(2);
  const rounds = 3 + (i % 3);
  for (let r = 0; r < rounds; r++) {
    const last = r === rounds - 1;
    s.engineering(25, !last && (i + r) % 4 === 0 ? "failed" : "succeeded");
    s.checksPassed(2);
    s.agent(3, "design");
    if (!last && r % 2 === 1) s.checksFailed(5);
    else s.checksPassed(5);
    s.agent(8, "code-review");
    if (last) s.codePassed(0);
    else s.codeSentBack(0);
    if (r === 1 && i % 2 === 1) {
      s.escalated(0, "rules", 1);
      s.command(0, "run", "stopped");
      s.decided(110 + i * 13, "allowed");
      s.command(1, "allow");
    }
    s.deployed(2);
  }
  s.command(1, "run");
  s.deployed(4);
  s.decided(200 + i * 31, "accepted");
  s.command(2, "accept");
  return s;
}

const ORDINARY = [1, 2, 3, 4, 5, 6].map(ordinary);

/** The log of AC60's deliveries, oldest first. */
export const COUNTED_DELIVERIES: readonly Script[] = [OLD, BIG, ...ORDINARY, QUIET].sort(
  (a, b) => Date.parse(a.events[0]!.time) - Date.parse(b.events[0]!.time),
);

/** Events of no delivery, which are in no delivery's facts. */
const LOOSE: readonly Event[] = [
  friction("counted-1", "2026-11-05 08:00", ALPHA_PATH, "the review waited overnight"),
  friction("counted-2", "2026-11-06 08:00", null, "a note about no project"),
  {
    id: hex("counted released"),
    time: "2026-11-06T09:00:00+00:00",
    type: "orc.owner.decided.v1",
    project: ALPHA_PATH,
    change: null,
    delivery: null,
    source: V2,
    data: { decision: "released", version: "1" },
  },
];

/** The log of AC60. */
export const COUNTED: readonly Event[] = inLogOrder([...COUNTED_DELIVERIES.flatMap((d) => d.events), ...LOOSE]);

// ---------------------------------------------------------------------------------------------------------
// LARGE: 160 deliveries, one started each day. The last has the most build attempts and the longest wait.

function largeDelivery(i: number): Script {
  const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
  const s = script(`large-${String(i).padStart(3, "0")}`, ALPHA_PATH, `${day} 08:00`);
  s.command(0, "spec-new");
  s.decided(31, "approved");
  s.engineering(20, "failed");
  s.checksFailed(1);
  s.engineering(20);
  s.codeSentBack(9);
  s.escalated(0, "review rounds", 3);
  s.command(0, "run", "stopped");
  s.decided(i === 159 ? 900 : 42, "sent back");
  if (i === 159) s.engineering(10, "timed out");
  s.engineering(20);
  s.codePassed(9);
  s.command(0, "run");
  s.decided(53, "accepted");
  return s;
}

export const LARGE_DELIVERIES: readonly Script[] = Array.from({ length: 160 }, (_, i) => largeDelivery(i));

/** The log of AC61. */
export const LARGE: readonly Event[] = inLogOrder(LARGE_DELIVERIES.flatMap((d) => d.events));

// ---------------------------------------------------------------------------------------------------------
// Two small logs for AC66: two deliveries sharing the most build attempts, and one with no attempt and no wait.

const tieA = script("tie-a", ALPHA_PATH, "2026-11-02 09:00");
tieA.engineering(0);
tieA.engineering(30);
const tieB = script("tie-b", BETA_PATH, "2026-11-03 09:00");
tieB.engineering(0);
tieB.engineering(30, "failed");
const tieC = script("tie-c", BETA_PATH, "2026-11-04 09:00");
tieC.engineering(0);

export const TIE = { most: [tieA.id, tieB.id], events: inLogOrder([tieA, tieB, tieC].flatMap((d) => d.events)) };

const idle = script("idle-change", ALPHA_PATH, "2026-11-02 09:00");
idle.agent(0, "design");
idle.command(1, "spec-new");

export const IDLE: readonly Event[] = idle.events;
