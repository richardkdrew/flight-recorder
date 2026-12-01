// The log and the fake `gh` output for the flight-export acceptance tests (docs/specs/curated-export.md).
//
// The events are listed in the order they are inserted, which is their `seq`. Projects are full folder paths,
// as in the factory's live log:
//   - flight-recorder under /Users/x/Projects/flight-recorder (deliveries A to D, and notes),
//   - flight-recorder again under /private/tmp/clone/flight-recorder (delivery E, and a note),
//   - tide-tables under /Users/x/Projects/tide-tables (a delivery and a note), which must not be exported,
//   - flight-recorder-site under /home/x/src/flight-recorder-site, whose last segment is not flight-recorder,
//   - and a note with no project.
// The last event inserted, N0, is a flight-recorder note timed before every other event, so the log's order
// (seq) and the order by time differ for it, and no delivery of flight-recorder has an event at or before it.

import { createHash } from "node:crypto";

import type { Event } from "./events.ts";

export const PUBLISHED = "flight-recorder";
export const REPO = "richardkdrew/flight-recorder";
export const GH_ARGS = ["pr", "list", "--repo", REPO, "--state", "all", "--limit", "1000", "--json", "number,headRefName"];
export const prUrl = (n: number): string => `https://github.com/${REPO}/pull/${String(n)}`;

export const FR_PATH = "/Users/x/Projects/flight-recorder";
export const FR_CLONE_PATH = "/private/tmp/clone/flight-recorder";
export const TIDE_PATH = "/Users/x/Projects/tide-tables";
export const SITE_PATH = "/home/x/src/flight-recorder-site";
export const ALL_PATHS = [FR_PATH, FR_CLONE_PATH, TIDE_PATH, SITE_PATH];
/** The last segments of the projects in the log other than flight-recorder. */
export const OTHER_PROJECTS = ["tide-tables", "flight-recorder-site"];

const SOURCE = "orc@" + "5".repeat(40);
const COMMIT = "c5".repeat(20);

/** A 32-character hex id, the same for the same label. */
export function hex(label: string): string {
  return createHash("sha256").update(`flight-export acceptance: ${label}`).digest("hex").slice(0, 32);
}

/** "09:00" on 2026-11-02, as orc writes times: UTC with +00:00. */
const at = (clock: string): string => `2026-11-02T${clock}:00+00:00`;

function event(
  label: string,
  clock: string,
  type: string,
  project: string | null,
  d: { id: string; change: string } | null,
  data: Record<string, unknown>,
): Event {
  return { id: hex(label), time: at(clock), type, project, change: d?.change ?? null, delivery: d?.id ?? null, source: SOURCE, data };
}

const delivery = (label: string, change: string) => ({ id: hex(`delivery ${label}`), change });

export const A = delivery("A", "the-front-door"); // one pull request: #17
export const B = delivery("B", "curated-export"); // one pull request: #21 (and two branches that only look like it)
export const C = delivery("C", "reused-branch"); // two pull requests on the same head branch: null
export const D = delivery("D", "no-pr-yet"); // no pull request: null
export const E = delivery("E", "ask-flight"); // one pull request, #3; in the second flight-recorder folder
const T = delivery("T", "tide-change"); // tide-tables
const S = delivery("S", "site-change"); // flight-recorder-site

const agent = (outcome: string) => ({
  outcome,
  agent: "engineering",
  harness: "claude",
  model: "claude-opus-5-5",
  models: ["claude-opus-5-5"],
  effort: "high",
  brief: "ab".repeat(8),
  seconds: 600,
  input_tokens: 48213,
  cached_tokens: 12007,
  output_tokens: 6109,
  cost_usd: 1.2345,
});
const command = (cmd: string) => ({ seconds: 900, outcome: "succeeded", command: cmd });
const decided = (decision: string) => ({
  version: "1",
  decision,
  questions: 0,
  despite_review: false,
  commit: COMMIT,
  reviewed_commit: COMMIT,
});
const note = (text: string) => ({ note: text });

export const AC37_NOTE =
  "stuck on /Users/x/Projects/tide-tables/src/a.ts (and ~/notes.md), mail a.b@example.com; Tide-Tables again, and/or flight-recorder";
export const AC37_EXPORTED = "stuck on [path] (and [path]), mail [email address]; [project] again, and/or flight-recorder";

/** Each flight-recorder friction note in the log, by its label, and the note the export must hold. */
export const NOTES: Record<string, { readonly note: string; readonly exported: string }> = {
  N1: {
    note: "the review took three rounds and/or more – naïve café ☕",
    exported: "the review took three rounds and/or more – naïve café ☕",
  },
  N_TIE_BEFORE: { note: "the build waited on the owner", exported: "the build waited on the owner" },
  N_TIE_AFTER: {
    note: "spec drafted in ./docs/specs/x.md, then reviewed",
    exported: "spec drafted in [path], then reviewed",
  },
  N2: {
    note: "mail owner.name+orc@mail.example.org: no reply; see /Users/x/Projects/flight-recorder/apps/cli/src/cli.ts:120.",
    exported: "mail [email address]: no reply; see [path].",
  },
  N3: { note: AC37_NOTE, exported: AC37_EXPORTED },
  N4: {
    note: "logs in tmp/private/var and srv/home/x/y, `~/Library/Logs/orc.log` empty, (see [~/notes.md])",
    exported: "logs in [path] and [path], `[path]` empty, (see [[path]])",
  },
  N5: {
    note: "Flight-Recorder-Site and TIDE-TABLES differ, tide-tables2 and flight-recorder stay",
    exported: "[project] and [project] differ, tide-tables2 and flight-recorder stay",
  },
  N0: {
    note: "nothing built yet; key in /Users/x/.config/orc",
    exported: "nothing built yet; key in [path]",
  },
};

const frNote = (label: keyof typeof NOTES & string, clock: string, project = FR_PATH): Event =>
  event(label, clock, "orc.friction.noted.v1", project, null, note(NOTES[label]!.note));

/** The whole log, in seq order. */
export const EXPORT_EVENTS: readonly Event[] = [
  event("t1", "08:00", "orc.command.finished.v1", TIDE_PATH, T, command("build")),
  event("a1", "09:00", "orc.agent.finished.v1", FR_PATH, A, agent("succeeded")),
  event("a2", "09:30", "orc.command.finished.v1", FR_PATH, A, command("build")),
  event("a3", "10:00", "orc.owner.decided.v1", FR_PATH, A, decided("accepted")),
  frNote("N1", "10:30"),
  frNote("N_TIE_BEFORE", "11:00"),
  event("b1", "11:00", "orc.command.finished.v1", FR_PATH, B, command("spec")),
  frNote("N_TIE_AFTER", "11:00"),
  event("b2", "11:20", "orc.checks.recorded.v1", FR_PATH, B, {
    where: "CI",
    commit: COMMIT,
    passed: 20,
    failed: 0,
    suites: [{ passed: 12, name: "unit", failed: 0, timing: { wall: 3.5, cpu: 2 } }],
  }),
  event("t2", "11:30", "orc.agent.finished.v1", TIDE_PATH, T, agent("succeeded")),
  event("tnote", "11:40", "orc.friction.noted.v1", TIDE_PATH, null, note("TIDE-TABLES stuck in /Users/x/Projects/tide-tables/src")),
  event("nullnote", "11:45", "orc.friction.noted.v1", null, null, note("a note with no project, about /Users/x/secret")),
  frNote("N2", "12:00"),
  event("c1", "13:00", "orc.command.finished.v1", FR_PATH, C, command("build")),
  event("c2", "13:10", "orc.review.recorded.v1", FR_PATH, C, {
    verdict: "changes_requested",
    kind: "code",
    commit: COMMIT,
    blocking: 1,
    should_fix: 2,
    observation: 0,
  }),
  event("s1", "13:20", "orc.command.finished.v1", SITE_PATH, S, command("build")),
  frNote("N3", "13:30"),
  frNote("N4", "13:40"),
  event("d1", "14:00", "orc.agent.finished.v1", FR_PATH, D, agent("failed")),
  event("e1", "14:10", "orc.command.finished.v1", FR_CLONE_PATH, E, command("build")),
  event("e2", "14:20", "orc.owner.decided.v1", FR_CLONE_PATH, E, decided("accepted")),
  frNote("N5", "14:30", FR_CLONE_PATH),
  frNote("N0", "08:30"),
];

/** The labels of the events the export holds, in the log's order (seq). */
export const EXPORTED_LABELS = [
  "a1", "a2", "a3", "N1", "N_TIE_BEFORE", "b1", "N_TIE_AFTER", "b2", "N2",
  "c1", "c2", "N3", "N4", "d1", "e1", "e2", "N5", "N0",
];

/** Each exported event's pull request number, or null. */
export const PULL_REQUESTS: Record<string, number | null> = {
  a1: 17, a2: 17, a3: 17,
  N1: 17, // after A's last event, before B's first
  N_TIE_BEFORE: 17, // at the same time as b1, but before it in seq
  b1: 21,
  N_TIE_AFTER: 21, // at the same time as b1, and after it in seq
  b2: 21,
  N2: 21, // tide-tables events come between, but they are another project's
  c1: null, c2: null, // two pull requests on feat/reused-branch
  N3: null, N4: null, // under reused-branch
  d1: null, // no pull request for no-pr-yet
  e1: 3, e2: 3, N5: 3,
  N0: null, // before any delivery of flight-recorder, though last in seq
};

export const EXPORT_COUNTS = { events: 18, deliveries: 5, notes: 8, notesChanged: 6, unlinked: 6 };

/** The log's event with this label. */
export function byLabel(label: string): Event {
  const id = hex(label);
  const found = EXPORT_EVENTS.find((e) => e.id === id);
  if (!found) throw new Error(`fixture: no event ${label}`);
  return found;
}

/** `gh pr list`'s output for this log, printed as gh prints JSON. */
export const GH_PULL_REQUESTS = JSON.stringify(
  [
    { number: 30, headRefName: "feat/tide-change" },
    { number: 23, headRefName: "docs/old/curated-export" },
    { number: 22, headRefName: "feat/curated-export-v2" },
    { number: 21, headRefName: "feat/curated-export" },
    { number: 17, headRefName: "feat/the-front-door" },
    { number: 9, headRefName: "feat/reused-branch" },
    { number: 5, headRefName: "feat/reused-branch" },
    { number: 3, headRefName: "feat/ask-flight" },
  ],
  null,
  2,
) + "\n";

/** A log in which every exported event has a pull request: one delivery, then a note under it. */
const L = delivery("L", "linked-change");
export const LINKED_EVENTS: readonly Event[] = [
  event("l1", "09:00", "orc.command.finished.v1", FR_PATH, L, command("build")),
  event("lnote", "09:30", "orc.friction.noted.v1", FR_PATH, null, note("all fine")),
];
export const GH_LINKED = JSON.stringify([{ number: 40, headRefName: "feat/linked-change" }]) + "\n";

/** A log with no event of flight-recorder: other projects' events and a note with no project. */
export const NO_FR_EVENTS: readonly Event[] = EXPORT_EVENTS.filter(
  (e) => e.project === null || e.project === TIDE_PATH || e.project === SITE_PATH,
);
