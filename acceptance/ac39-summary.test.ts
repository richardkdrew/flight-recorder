// AC39: when it writes the file, `flight export` prints on stdout `wrote <n> events from <d> deliveries of
// flight-recorder to <file>`, then `removed private detail from <k> of <f> friction notes`, then, only when any
// event's `pull_request` is null, `no pull request for <m> events`, then `nothing is committed: read it, then
// commit it yourself`, and exits 0.

import { test } from "node:test";
import assert from "node:assert/strict";

import { EXPORT_COUNTS, GH_LINKED, LINKED_EVENTS } from "./fixtures/export.ts";
import { exportSetup, exportTo, ghPrints, showE } from "./export-support.ts";

const NOTHING_COMMITTED = "nothing is committed: read it, then commit it yourself";

test("AC39 with events that have no pull request, stdout is the four lines with their counts, and it exits 0", async () => {
  const { log, out, env } = exportSetup();
  const run = await exportTo(out, log, { env });
  const c = EXPORT_COUNTS;
  assert.equal(
    run.stdout,
    [
      `wrote ${c.events} events from ${c.deliveries} deliveries of flight-recorder to ${out}`,
      `removed private detail from ${c.notesChanged} of ${c.notes} friction notes`,
      `no pull request for ${c.unlinked} events`,
      NOTHING_COMMITTED,
      "",
    ].join("\n"),
    showE(run),
  );
  assert.equal(run.code, 0, showE(run));
});

test("AC39 when every event has a pull request, stdout has no 'no pull request' line, and it exits 0", async () => {
  const { log, out, env } = exportSetup(LINKED_EVENTS);
  const run = await exportTo(out, log, { env, gh: ghPrints(GH_LINKED) });
  assert.equal(
    run.stdout,
    [
      `wrote 2 events from 1 deliveries of flight-recorder to ${out}`,
      "removed private detail from 0 of 1 friction notes",
      NOTHING_COMMITTED,
      "",
    ].join("\n"),
    showE(run),
  );
  assert.equal(run.code, 0, showE(run));
});
