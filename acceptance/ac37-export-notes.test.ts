// AC37: in each exported friction note, every filesystem path (as AC20 defines one) is replaced by `[path]`,
// every email address (as AC20 defines one) by `[email address]`, and the last path segment of every project in
// the log other than `flight-recorder`, as a whole word in any case, by `[project]`; the rest of the note is
// unchanged. The note `stuck on /Users/x/Projects/tide-tables/src/a.ts (and ~/notes.md), mail a.b@example.com;
// Tide-Tables again, and/or flight-recorder`, in a log that also holds the project
// `/Users/x/Projects/tide-tables`, is exported as `stuck on [path] (and [path]), mail [email address]; [project]
// again, and/or flight-recorder`.

import { test } from "node:test";
import assert from "node:assert/strict";

import * as core from "../packages/core/src/index.ts";
import { AC37_EXPORTED, AC37_NOTE, NOTES, OTHER_PROJECTS, TIDE_PATH, hex } from "./fixtures/export.ts";
import { exportSetup, exportedEvents, exportTo, showE } from "./export-support.ts";

async function exportedNotes() {
  const { log, out, env } = exportSetup();
  const run = await exportTo(out, log, { env });
  assert.equal(run.code, 0, showE(run));
  const events = exportedEvents(out, run);
  return { run, events };
}

for (const [label, { note, exported }] of Object.entries(NOTES)) {
  test(`AC37 the note '${note}' is exported as '${exported}'`, async () => {
    const { run, events } = await exportedNotes();
    const e = events.find((x) => x.id === hex(label));
    assert.ok(e, `note ${label} is not in the export\n${showE(run)}`);
    assert.equal((e.data as Record<string, unknown>).note, exported);
  });
}

test("AC37 the spec's example note, in a log that also holds /Users/x/Projects/tide-tables, is exported as the spec says", async () => {
  assert.equal(TIDE_PATH, "/Users/x/Projects/tide-tables");
  const { run, events } = await exportedNotes();
  const e = events.find((x) => x.id === hex("N3"));
  assert.ok(e, `the example note is not in the export\n${showE(run)}`);
  assert.equal((e.data as Record<string, unknown>).note, AC37_EXPORTED);
});

test("AC37 every exported note passes propose's check: findPrivateDetail finds no path, address or other project in it", async () => {
  const { events } = await exportedNotes();
  const notes = events.filter((e) => e.type === "orc.friction.noted.v1").map((e) => String((e.data as Record<string, unknown>).note));
  assert.equal(notes.length, Object.keys(NOTES).length);
  for (const note of notes) {
    assert.equal(core.findPrivateDetail([note], [], OTHER_PROJECTS), null, `findPrivateDetail found something in '${note}'`);
  }
});

test("AC37 removePrivateDetail(text, projectNames) from @flight/core turns the spec's example note into the spec's result", () => {
  const remove = (core as Record<string, unknown>).removePrivateDetail;
  assert.equal(typeof remove, "function", "@flight/core exports no removePrivateDetail");
  assert.equal((remove as (t: string, p: readonly string[]) => string)(AC37_NOTE, ["tide-tables"]), AC37_EXPORTED);
});
