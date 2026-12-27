// Logs whose free text holds paths and email addresses, for outcome 002's criteria 9 and 10.
//
// FREE_TEXT is RETRO (fixtures/factory-retro.ts), a factory log whose retro covers A, B and C, with more decisions,
// merges and friction notes on them. FILTERED holds what each one's data must be once its free text is filtered, written
// out by hand. ORC_FREE_TEXT is a log of orc's events with the same kinds of text in its friction notes and elsewhere.

import type { Event } from "./events.ts";
import { PROPOSAL, RETRO } from "./factory-retro.ts";
import { BETA_PATH, event, FACTORY_PATH, inLogOrder, outcome, RECORDER_PATH, SAME_OUTCOME } from "./factory.ts";
import { PRIVATE_EVENTS, PROPOSAL as ORC_PROPOSAL, RETRO_REPLY as ORC_RETRO_REPLY, TIDE_PATH } from "./private-notes.ts";
import { proposalReply } from "./propose.ts";
import { retroReply, type Reply } from "./replies.ts";
import { at, delivery, hex } from "./retro.ts";

export const DECIDED = "factory.decision.made.v2";
export const MERGED = "factory.task.merged.v2";
export const NOTED = "factory.friction.noted.v1";

/** What no text the retro prints or sends may hold: the starts of the paths below, and the addresses. */
export const PRIVATE = ["/Users/", "/private/", "~/", "./scripts", "a.b@example.com", "owner+factory@mail.example.org"];

const a = outcome(RECORDER_PATH, SAME_OUTCOME);
const b = outcome(BETA_PATH, SAME_OUTCOME);
const c = outcome(FACTORY_PATH, "002-flight-recorder-reads-the-factory-s-own-log");

type Case = { readonly event: Event; readonly filtered: Record<string, string> };

/** `e` with `fields` in its data as the log holds them, and what they must be once filtered. */
const holding = (e: Event, fields: Record<string, string>, filtered: Record<string, string>): Case => ({
  event: { ...e, data: { ...e.data, ...fields } },
  filtered,
});

const note = (label: string, time: string, project: string | null, fields: Record<string, string>, filtered: Record<string, string>): Case =>
  holding(event(`free text ${label}`, time, NOTED, { project, change: null, delivery: null }, { by: "owner" }), fields, filtered);

const CASES = {
  // One decision of each kind, by the Owner and by the Chief, with a task and without.
  allowed: holding(
    a.allowed("free text allowed", "2026-12-01 12:25", "12", "owner", ["ci"]),
    { reason: "The workflow in /Users/someone/Work/flight-recorder/.github/ci.yml is mine; ask a.b@example.com." },
    { reason: "The workflow in [path] is mine; ask [email address]." },
  ),
  keyDecision: holding(
    b.keyDecision("free text key decision", "2026-12-01 11:40", "owner"),
    { reason: "beta-site keeps its notes (~/Clients/notes.md), and/or mails owner+factory@mail.example.org" },
    { reason: "beta-site keeps its notes ([path]), and/or mails [email address]" },
  ),
  ranRole: holding(
    c.ranRole("free text ran role", "2026-12-03 10:55", "44", "chief", "tester"),
    { reason: "The tester wrote /private/tmp/x/out.jsonl, not ./scripts/out.jsonl: run it again." },
    { reason: "The tester wrote [path], not [path]: run it again." },
  ),
  mergedPath: holding(
    b.merged("free text merged", "2026-12-01 12:30", "12", "owner"),
    { reason: "Checked at `/Users/someone/Clients/beta-site/dist`, and it holds." },
    { reason: "Checked at `[path]`, and it holds." },
  ),
  mergedAddress: holding(
    c.merged("free text merged", "2026-12-03 11:30", "44", "chief"),
    { reason: "a.b@example.com agreed the design in ~/design.md" },
    { reason: "[email address] agreed the design in [path]" },
  ),
  // Under B, whose events are around it, and under no outcome, since it has no project.
  noteUnderB: note(
    "note under B",
    "2026-12-01 11:45",
    BETA_PATH,
    { title: "002-FREE-B: stuck on /Users/someone/Clients/beta-site/a.ts, mail a.b@example.com", issue: "/Users/someone/Clients/beta-site/issues/92.md" },
    { title: "002-FREE-B: stuck on [path], mail [email address]", issue: "[path]" },
  ),
  noteUnderNone: note(
    "note under none",
    "2026-12-02 15:00",
    null,
    {
      title: "002-FREE-NONE: ~/todo.md is out of date",
      issue: "https://github.com/richardkdrew/agentic-software-factory-v3/issues/93 from owner+factory@mail.example.org",
    },
    {
      title: "002-FREE-NONE: [path] is out of date",
      issue: "https://github.com/richardkdrew/agentic-software-factory-v3/issues/93 from [email address]",
    },
  ),
} as const;

const ALL: readonly Case[] = Object.values(CASES);

export const NOTES = [CASES.noteUnderB, CASES.noteUnderNone];

/** The events whose free text holds something private, as the log holds them. */
export const PRIVATE_TEXT_EVENTS: readonly Event[] = ALL.map((x) => x.event);

export const FREE_TEXT: readonly Event[] = inLogOrder([...RETRO, ...PRIVATE_TEXT_EVENTS]);

/** The data of the event `e` of FREE_TEXT as the retro must send it: only its free text differs, and only where it is private. */
export function filteredData(e: Event): Record<string, unknown> {
  return { ...e.data, ...ALL.find((x) => x.event.id === e.id)?.filtered };
}

/** A cause that cites every event of CASES, so a proposal receives them all. */
const CAUSE = { text: "002-FREE-CAUSE: decisions were taken over the same files again", cites: PRIVATE_TEXT_EVENTS.map((e) => e.id) };
export const FREE_TEXT_RETRO: Reply = retroReply([CAUSE], []);
export const FREE_TEXT_PROPOSAL: Reply = proposalReply({ ...PROPOSAL, cites: CAUSE.cites.slice(0, 2) });

// ---------------------------------------------------------------------------------------------------------
// orc's log: the friction notes of fixtures/private-notes.ts, a problem's `issue` and a decision with a `reason`.

const harbour = delivery("pd-harbour", TIDE_PATH, "harbour-times");
const decided = harbour.decided("free text", "2026-11-10 11:00", "allowed");

/** Not friction notes, so a retro of orc's log sends them as they are. */
export const ORC_OTHER_TEXT: readonly Event[] = [
  { ...decided, data: { ...decided.data, reason: "The file /Users/x/Projects/tide-tables/ci.yml is mine, says a.b@example.com" } },
  { ...decided, id: hex("pd-harbour problem"), time: at("2026-11-10 13:00"), type: "orc.problem.reported.v1", data: { issue: "~/issues/7.md, from a.b@example.com" } },
];

export const ORC_FREE_TEXT: readonly Event[] = inLogOrder([...PRIVATE_EVENTS, ...ORC_OTHER_TEXT]);
export const ORC_NOTES: readonly Event[] = PRIVATE_EVENTS.filter((e) => e.type === "orc.friction.noted.v1");
export const ORC_DELIVERY = harbour.id;
export { ORC_RETRO_REPLY };
export const ORC_PROPOSAL_REPLY: Reply = proposalReply(ORC_PROPOSAL);
