// The log and replies for the retro-private-detail acceptance tests (docs/specs/retro-private-detail.md):
// two covered changes of /Users/x/Projects/tide-tables, AC45's note under the first of them, and a second
// copy of the note under no change. No other event holds `/Users/`, `/private/`, `~/` or `@` in its data.

import type { Event } from "./events.ts";
import { retroReply, type Reply } from "./replies.ts";
import { byTime, delivery, friction, hex } from "./retro.ts";
import { proposalReply, type Proposal } from "./propose.ts";

export const TIDE_PATH = "/Users/x/Projects/tide-tables";

/** The note as the log holds it. */
export const PRIVATE_NOTE =
  "stuck on /Users/x/Projects/tide-tables/src/a.ts (and ~/notes.md), wrote /private/tmp/x/out.jsonl, mail a.b@example.com; Tide-Tables again, and/or flight-recorder";

/** The note as AC46 expects the model to receive it. */
export const FILTERED_NOTE =
  "stuck on [path] (and [path]), wrote [path], mail [email address]; Tide-Tables again, and/or flight-recorder";

/** The note as AC45 expects it printed in Markdown, before its id. */
export const PRINTED_NOTE =
  "stuck on \\[path\\] (and \\[path\\]), wrote \\[path\\], mail \\[email address\\]; Tide-Tables again, and/or flight-recorder";

/** The note's list item as AC45 expects it, for the note `id`. */
export const noteItem = (id: string): string => `- ${PRINTED_NOTE} (\`${id}\`)`;

const harbour = delivery("pd-harbour", TIDE_PATH, "harbour-times");
const moon = delivery("pd-moon", TIDE_PATH, "moon-phases");

export const HARBOUR_HEADING = "harbour-times (tide-tables)";
export const MOON_HEADING = "moon-phases (tide-tables)";

/** The note under harbour-times. */
export const NOTE_UNDER_CHANGE = hex("note pd-under-change");
/** The second copy, with no project, under `## Other friction notes`. */
export const NOTE_UNDER_OTHER = hex("note pd-under-other");

const moonBuild = moon.command("build", "2026-11-11 09:30", "build", "succeeded");
const moonAccept = moon.decided("accept", "2026-11-11 12:00", "accepted");

export const PRIVATE_EVENTS: readonly Event[] = byTime([
  harbour.agent("eng", "2026-11-10 09:00", "engineering", "succeeded"),
  harbour.command("build", "2026-11-10 09:30", "build", "succeeded"),
  friction("pd-under-change", "2026-11-10 10:00", TIDE_PATH, PRIVATE_NOTE),
  harbour.decided("accept", "2026-11-10 12:00", "accepted"),
  moon.agent("eng", "2026-11-11 09:00", "engineering", "succeeded"),
  moonBuild,
  friction("pd-under-other", "2026-11-11 10:00", null, PRIVATE_NOTE),
  moonAccept,
]);

/** A cause that cites both copies of the note and an event of the other change, so it spans 2 changes. */
export const CAUSE = {
  text: "PD-CAUSE: builds stopped on the same kind of file again",
  cites: [NOTE_UNDER_CHANGE, NOTE_UNDER_OTHER, moonBuild.id],
};

export const RETRO_REPLY: Reply = retroReply(
  [CAUSE],
  [{ text: "PD-WELL: both changes were accepted the day they were built", cites: [moonAccept.id] }],
);

/** A proposal that passes the checks: it cites only ids the cause cites and names nothing private. */
export const PROPOSAL: Proposal = {
  title: "Say which file a stopped build was stuck on",
  problem: "Builds stopped twice on the same kind of file, and the owner had to look it up each time.",
  change: "Have orc name the file a build was stuck on when it stops.",
  cites: [NOTE_UNDER_CHANGE, moonBuild.id],
};

export const PROPOSAL_REPLY: Reply = proposalReply(PROPOSAL);
