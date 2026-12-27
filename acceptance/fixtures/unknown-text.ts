// A factory log whose events hold text fields the factory's catalogue does not know, for outcome 002's criterion 9.
//
// UNKNOWN_TEXT is RETRO (fixtures/factory-retro.ts) with the same unknown fields added to the data of every event the
// retro sends, whatever its type, so each one sits beside that type's own ids, commits, numbers and fixed values.

import type { Event } from "./events.ts";
import { PLAIN_NOTE, PROPOSAL, RETRO, RETRO_EVENTS_OF } from "./factory-retro.ts";
import { proposalReply } from "./propose.ts";
import { retroReply, type Reply } from "./replies.ts";

/** The fields no type of the catalogue has, as the log holds them. */
const UNKNOWN = {
  comment: "See /Users/someone/Work/flight-recorder/notes.md, or ask a.b@example.com.",
  extra: {
    note: "Copied from ~/Clients/plan.md by owner+factory@mail.example.org",
    lines: ["ran ./scripts/deploy", "nothing private here"],
    count: 3,
    done: false,
    none: null,
  },
};

/** The same fields as the retro must send them, written out by hand. */
export const UNKNOWN_FILTERED: Readonly<Record<string, unknown>> = {
  comment: "See [path], or ask [email address].",
  extra: {
    note: "Copied from [path] by [email address]",
    lines: ["ran [path]", "nothing private here"],
    count: 3,
    done: false,
    none: null,
  },
};

/** The events the retro sends, as RETRO holds them: those of the deliveries it covers, and the friction note. */
export const SENT: readonly Event[] = [...Object.values(RETRO_EVENTS_OF).flat(), PLAIN_NOTE];

const sentIds = new Set(SENT.map((e) => e.id));

export const UNKNOWN_TEXT: readonly Event[] = RETRO.map((e) => (sentIds.has(e.id) ? { ...e, data: { ...e.data, ...UNKNOWN } } : e));

/** The safe fields of the catalogue's types: ids, commits, numbers, true or false, and fixed values. */
export const SAFE: Readonly<Record<string, readonly string[]>> = {
  "factory.agent.finished.v2": ["session", "role", "outcome", "seconds", "input_tokens", "cached_tokens", "output_tokens"],
  "factory.checks.recorded.v2": ["session", "commit", "passed"],
  "factory.command.finished.v1": ["session", "outcome", "seconds", "code"],
  "factory.decision.made.v2": ["session", "commit", "decision", "by", "role"],
  "factory.friction.noted.v1": ["session", "by"],
  "factory.outcome.created.v1": ["session", "by"],
  "factory.outcome.status_changed.v1": ["session", "status", "by"],
  "factory.review.recorded.v2": ["session", "commit", "verdict", "same_vendor", "blocking", "should_fix", "observation", "round"],
  "factory.task.created.v1": ["session", "issue", "by"],
  "factory.task.merged.v2": ["session", "commit", "pr", "by"],
  "factory.task.pushed.v2": ["session", "commit", "pr", "role", "unfinished"],
  "factory.task.stopped.v1": ["session", "commit", "reason", "kinds", "count", "whose"],
  "factory.tests.frozen.v2": ["session", "commit", "tree", "by", "again"],
};

/** A cause that cites every event sent, so a proposal receives them all. */
const CAUSE = { text: "002-UNKNOWN-CAUSE: the same files came up again", cites: SENT.map((e) => e.id) };
export const UNKNOWN_TEXT_RETRO: Reply = retroReply([CAUSE], []);
export const UNKNOWN_TEXT_PROPOSAL: Reply = proposalReply({ ...PROPOSAL, cites: CAUSE.cites.slice(0, 2) });
