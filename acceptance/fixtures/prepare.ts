// A small published data set for the flight-prepare acceptance tests (docs/specs/prepared-answers.md), in the
// format `flight export` writes, and the hand-written replies that answer the five suggested questions and the
// retro over it.
//
// Three accepted deliveries of flight-recorder and one friction note, 11 events. Two deliveries have their
// earliest event somewhere other than their first line, so a citation of the delivery must find it by time:
//   - Q's first line is q3 (11:20); qa and qb both come at 11:00, later in the file, and qa comes before qb,
//   - R's first line is r2 (14:30); r1 comes at 14:00, later in the file.

import { createHash } from "node:crypto";

import { answer, notEnoughData, retroReply, toolUse, type Reply } from "./replies.ts";

/** The five questions the owner chose (Q1), in order. */
export const FIVE_QUESTIONS = [
  "Which change took the most build attempts, and what stopped it?",
  "Which change waited longest on the owner, and at which step?",
  "How often did code review send a change back, and which changes?",
  "What did the factory escalate for, and how did the owner answer?",
  "Which friction notes repeat across changes?",
] as const;

export const PREFIX = "https://github.com/richardkdrew/flight-recorder/pull/";

/** One line of the published data set, as `flight export` writes it. */
export type PublishedLine = {
  change: string | null;
  data: Record<string, unknown>;
  delivery: string | null;
  id: string;
  project: string;
  pull_request: string | null;
  source: string;
  time: string;
  type: string;
};

/** A 32-character hex id, the same for the same label. */
export function pid(label: string): string {
  return createHash("sha256").update(`flight-prepare acceptance: ${label}`).digest("hex").slice(0, 32);
}

const SOURCE = "orc@" + "6".repeat(40);
const COMMIT = "c6".repeat(20);
const at = (clock: string): string => `2026-11-02T${clock}:00+00:00`;

export const P = pid("delivery P");
export const Q = pid("delivery Q");
export const R = pid("delivery R");

function line(
  label: string,
  clock: string,
  type: string,
  d: { id: string; change: string; pr: number } | null,
  data: Record<string, unknown>,
): PublishedLine {
  return {
    change: d?.change ?? null,
    data,
    delivery: d?.id ?? null,
    id: pid(label),
    project: "flight-recorder",
    pull_request: d ? `${PREFIX}${String(d.pr)}` : null,
    source: SOURCE,
    time: at(clock),
    type,
  };
}

const DP = { id: P, change: "the-front-door", pr: 17 };
const DQ = { id: Q, change: "curated-export", pr: 21 };
const DR = { id: R, change: "ask-flight", pr: 3 };

const agent = { agent: "engineering", outcome: "succeeded", seconds: 600 };
const command = (name: string) => ({ command: name, outcome: "succeeded", seconds: 900 });
const accepted = { commit: COMMIT, decision: "accepted", despite_review: false, questions: 0, reviewed_commit: COMMIT, version: "1" };

export const IDS = {
  p1: pid("p1"),
  p2: pid("p2"),
  p3: pid("p3"),
  q3: pid("q3"),
  qa: pid("qa"),
  qb: pid("qb"),
  q4: pid("q4"),
  n1: pid("n1"),
  r2: pid("r2"),
  r1: pid("r1"),
  r3: pid("r3"),
};

/** The data set's events, in file order. */
export const PREPARE_LINES: readonly PublishedLine[] = [
  line("p1", "09:00", "orc.agent.finished.v1", DP, agent),
  line("p2", "09:30", "orc.command.finished.v1", DP, command("build")),
  line("p3", "10:00", "orc.owner.decided.v1", DP, accepted),
  line("q3", "11:20", "orc.review.recorded.v1", DQ, { blocking: 1, commit: COMMIT, kind: "code", verdict: "changes" }),
  line("qa", "11:00", "orc.command.finished.v1", DQ, command("spec")),
  line("qb", "11:00", "orc.checks.recorded.v1", DQ, { commit: COMMIT, failed: 0, passed: 20, where: "CI" }),
  line("q4", "12:00", "orc.owner.decided.v1", DQ, accepted),
  line("n1", "12:30", "orc.friction.noted.v1", null, { note: "the build waited on the owner overnight" }),
  line("r2", "14:30", "orc.command.finished.v1", DR, command("build")),
  line("r1", "14:00", "orc.agent.finished.v1", DR, agent),
  line("r3", "15:00", "orc.owner.decided.v1", DR, accepted),
];

/** The earliest event of each delivery, by time and then by line order. */
export const EARLIEST: Readonly<Record<string, string>> = { [P]: IDS.p1, [Q]: IDS.qa, [R]: IDS.r1 };

/** What each question's final reply says, in the order of the five questions. */
export type Expected =
  | { readonly kind: "answer"; readonly text: string; readonly cites: readonly string[] }
  | { readonly kind: "not_enough_data"; readonly needs: string };

export const EXPECTED: readonly Expected[] = [
  { kind: "answer", text: "PREPARE-Q1: ask-flight took the most build attempts.", cites: [IDS.r1, R] },
  { kind: "answer", text: "PREPARE-Q2: curated-export waited longest, after its code review.", cites: [Q, IDS.q3] },
  { kind: "answer", text: "PREPARE-Q3: code review sent back one change, curated-export.", cites: [IDS.q3, Q, IDS.p2] },
  { kind: "not_enough_data", needs: "PREPARE-Q4: an escalation in the data set" },
  { kind: "answer", text: "PREPARE-Q5: one friction note, about waiting overnight.", cites: [IDS.n1] },
];

/** Each question's replies: the tool call that returns the ids its answer cites, then the answer. */
export const QUESTION_REPLIES: readonly (readonly Reply[])[] = [
  // Cites r1 twice: the file lists it once, in the reply's order.
  [toolUse("read_delivery", { delivery: R }), answer("PREPARE-Q1: ask-flight took the most build attempts.", [IDS.r1, R, IDS.r1])],
  [toolUse("read_delivery", { delivery: Q }), answer("PREPARE-Q2: curated-export waited longest, after its code review.", [Q, IDS.q3])],
  [
    toolUse("read_delivery", { delivery: Q }),
    toolUse("read_delivery", { delivery: P }),
    answer("PREPARE-Q3: code review sent back one change, curated-export.", [IDS.q3, Q, IDS.p2, Q]),
  ],
  [notEnoughData("PREPARE-Q4: an escalation in the data set")],
  [toolUse("find_events", { type: "orc.friction.noted.v1" }), answer("PREPARE-Q5: one friction note, about waiting overnight.", [IDS.n1])],
];

/** The retro's one reply: a cause over three changes, one over a single change (which the retro drops), and what went well. */
export const RETRO_REPLY: Reply = retroReply(
  [
    { text: "PREPARE-CAUSE: builds waited on the owner.", cites: [IDS.p2, Q, IDS.r2] },
    { text: "PREPARE-ONE-CHANGE: only the front door.", cites: [IDS.p1] },
  ],
  [{ text: "PREPARE-WENT-WELL: ask-flight was accepted first time.", cites: [R, IDS.r3, IDS.n1] }],
);

/** Every reply of a full run, in order: the five questions', then the retro's. */
export const ALL_REPLIES: readonly Reply[] = [...QUESTION_REPLIES.flat(), RETRO_REPLY];

/** How many requests each question sends with QUESTION_REPLIES. */
export const REQUESTS_PER_QUESTION = QUESTION_REPLIES.map((r) => r.length);

/** `lines` as the file `flight export` writes: one JSON object a line, keys sorted, ending in a newline. */
export function jsonl(lines: readonly Record<string, unknown>[]): string {
  return lines.map((l) => JSON.stringify(sortKeys(l))).join("\n") + "\n";
}

/** `value` with the keys of every object in it sorted. */
export function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, sortKeys((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}
