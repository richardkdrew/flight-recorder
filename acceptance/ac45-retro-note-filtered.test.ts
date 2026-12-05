// AC45: in a log whose friction note under a covered change is `stuck on /Users/x/Projects/tide-tables/src/a.ts
// (and ~/notes.md), wrote /private/tmp/x/out.jsonl, mail a.b@example.com; Tide-Tables again, and/or
// flight-recorder`, both `flight retro` and `flight propose` print that note's list item as `- stuck on \[path\]
// (and \[path\]), wrote \[path\], mail \[email address\]; Tide-Tables again, and/or flight-recorder (`<id>`)`, and
// their stdout holds no `/Users/`, no `/private/`, no `~/` and no `@`; the same holds for a copy of the note
// printed under `## Other friction notes`.
//
// The log is acceptance/fixtures/private-notes.ts: harbour-times and moon-phases, both of tide-tables, the note
// under harbour-times and a copy with no project under `## Other friction notes`.

import { test } from "node:test";
import assert from "node:assert/strict";

import * as core from "../packages/core/src/index.ts";
import { openLog } from "../apps/cli/src/sqlite-log.ts";
import {
  FILTERED_NOTE,
  HARBOUR_HEADING,
  NOTE_UNDER_CHANGE,
  NOTE_UNDER_OTHER,
  PRIVATE_EVENTS,
  PROPOSAL_REPLY,
  RETRO_REPLY,
  noteItem,
} from "./fixtures/private-notes.ts";
import { flightWith, showP } from "./propose-support.ts";
import { OTHER, retroSetup, sectionOf } from "./retro-support.ts";
import { show, type Run } from "./support.ts";

const FORBIDDEN = ["/Users/", "/private/", "~/", "@"];

async function run(command: "retro" | "propose"): Promise<Run> {
  const { log, env } = retroSetup(PRIVATE_EVENTS);
  const replies = command === "retro" ? [RETRO_REPLY] : [RETRO_REPLY, PROPOSAL_REPLY];
  const result = await flightWith([command, "--log", log], { env, replies, answer: null, gh: "absent" });
  assert.ok(result.requests.length >= 1, `flight ${command} sent no request\n${showP(result)}`);
  return result;
}

/** The one line of the section holding `id` is exactly the note's list item. */
function assertItem(result: Run, heading: string, id: string): void {
  const held = sectionOf(result, heading).lines.filter((l) => l.includes(id));
  assert.equal(held.length, 1, `"## ${heading}" should have exactly one line holding the note ${id}\n${show(result)}`);
  assert.equal(held[0]!.trimEnd(), noteItem(id), `the note's list item under "## ${heading}" is not as expected\n${show(result)}`);
}

function assertNothingPrivate(result: Run): void {
  for (const text of FORBIDDEN) {
    assert.ok(!result.stdout.includes(text), `stdout holds "${text}"\n${show(result)}`);
  }
}

for (const command of ["retro", "propose"] as const) {
  test(`AC45 flight ${command} prints the note under its change as '- stuck on \\[path\\] (and \\[path\\]), wrote \\[path\\], mail \\[email address\\]; ...'`, async () => {
    const result = await run(command);
    assertItem(result, HARBOUR_HEADING, NOTE_UNDER_CHANGE);
  });

  test(`AC45 flight ${command} prints the copy under '## Other friction notes' the same way`, async () => {
    const result = await run(command);
    assertItem(result, OTHER, NOTE_UNDER_OTHER);
  });

  test(`AC45 flight ${command}'s stdout holds no /Users/, no /private/, no ~/ and no @`, async () => {
    const result = await run(command);
    assertNothingPrivate(result);
  });
}

test("AC45 retro() from @flight/core gives the filtered note in the facts' notes and otherNotes", async () => {
  const { log } = retroSetup(PRIVATE_EVENTS);
  const opened = openLog(log);
  assert.ok(opened.ok, "the test's log did not open");
  if (RETRO_REPLY.kind !== "body") throw new Error("fixture: RETRO_REPLY is not a reply body");
  const body = RETRO_REPLY.body;
  try {
    const result = await core.retro({
      log: opened.value.reader,
      model: async function* () {
        yield body;
      },
      prompt: "",
      clock: () => 0,
    });
    const facts = result.ok ? result.value : result.error;
    const underChange = facts.changes.flatMap((c) => c.notes).filter((n) => n.id === NOTE_UNDER_CHANGE);
    assert.deepEqual(
      underChange.map((n) => n.note),
      [FILTERED_NOTE],
      `the note under its change should carry the filtered text\n${JSON.stringify(facts.changes, null, 2)}`,
    );
    const other = facts.otherNotes.filter((n) => n.id === NOTE_UNDER_OTHER);
    assert.deepEqual(
      other.map((n) => n.note),
      [FILTERED_NOTE],
      `the note under no change should carry the filtered text\n${JSON.stringify(facts.otherNotes, null, 2)}`,
    );
  } finally {
    opened.value.close();
  }
});
