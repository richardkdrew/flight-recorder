// AC47 (existing): a friction note with no filesystem path and no email address (as AC20 defines them) is printed
// by `flight retro` exactly as before this change, once, under the same heading, and the request sent to the
// model holds its text unchanged; after `flight seed <file>`, `flight retro --log <file>` still lists the note
// `2b00fbfddd465d1e8b9d3f19445dc37e` under `## tide-alerts (tide-tables)` with its text unchanged.
//
// The notes are the detail log's (acceptance/fixtures/retro.ts), placed as AC11 places them.

import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";

import { notEnoughData } from "./fixtures/replies.ts";
import { DETAIL, DETAIL_EVENTS, NOTES, heading, note, type NoteLabel } from "./fixtures/retro.ts";
import { OTHER, occurrences, retro, retroData, retroSetup, sectionOf } from "./retro-support.ts";
import { envFor, flight, show, tempDir, type Run } from "./support.ts";

/** Notes with no path and no address, and where AC11 puts them; f3 holds a `'` and multi a newline. */
const PLAIN: [NoteLabel, string, string][] = [
  ["f5", heading(DETAIL.y), "F5 note: the frozen tests needed correcting on plain-change"],
  ["f3", heading(DETAIL.w), "F3 note: small-fix's spec was approved quickly"],
  ["multi", heading(DETAIL.x), "FM note: the review waited on me overnight"],
  ["f6", OTHER, "F6 note: no project on this one"],
];

/** The text the request's `<retro>` data holds for the friction note `id`. */
function sentNote(run: Run, id: string): unknown {
  const request = run.requests[0];
  assert.ok(request, `the retro sent no request\n${show(run)}`);
  const data = retroData(request).value as { friction_notes?: { id?: unknown; data?: { note?: unknown } }[] };
  const found = (data.friction_notes ?? []).filter((n) => n.id === id);
  assert.equal(found.length, 1, `the request's friction_notes should hold the note ${id} once`);
  return found[0]!.data?.note;
}

function assertPrinted(run: Run, where: string, id: string, printed: string): void {
  assert.equal(occurrences(run.stdout, id), 1, `note ${id} should be printed exactly once\n${show(run)}`);
  const line = sectionOf(run, where).lines.find((l) => l.includes(id));
  assert.ok(line !== undefined, `note ${id} should be under "## ${where}"\n${show(run)}`);
  assert.equal(line.trimEnd(), `- ${printed} (\`${id}\`)`, `note ${id} is not printed as before\n${show(run)}`);
}

async function detailRetro(): Promise<Run> {
  const { log, env } = retroSetup(DETAIL_EVENTS);
  const run = await retro(["--log", log], { env, replies: [notEnoughData("more accepted changes")] });
  assert.equal(run.requests.length, 1, `the retro should send one request\n${show(run)}`);
  return run;
}

for (const [label, where, printed] of PLAIN) {
  test(`AC47 note ${label}, with no path and no address, is printed as before, once, under '## ${where}'`, async () => {
    const run = await detailRetro();
    assertPrinted(run, where, note(label), printed);
  });

  test(`AC47 the retro's request holds note ${label}'s text unchanged`, async () => {
    const run = await detailRetro();
    assert.equal(sentNote(run, note(label)), NOTES[label]);
  });
}

const SEEDED_NOTE = "2b00fbfddd465d1e8b9d3f19445dc37e";
const SEEDED_TEXT = "the dependency escalation waited overnight because I did not see it until the morning";

test("AC47 after flight seed, flight retro --log still lists note 2b00fbfd… under tide-alerts with its text unchanged", async () => {
  const dir = tempDir();
  const env = envFor(join(dir, "home"), join(dir, "state"));
  const file = join(dir, "seeded.db");
  const seeded = await flight(["seed", file], { env });
  assert.equal(seeded.code, 0, `flight seed should exit 0\n${show(seeded)}`);
  const run = await retro(["--log", file], { env, replies: [notEnoughData("more accepted changes from each factory version")] });
  assertPrinted(run, "tide-alerts (tide-tables)", SEEDED_NOTE, SEEDED_TEXT);
  assert.equal(sentNote(run, SEEDED_NOTE), SEEDED_TEXT);
});
