// AC38: `flight export` runs exactly one command, `gh` with the arguments `pr list --repo
// richardkdrew/flight-recorder --state all --limit 1000 --json number,headRefName`, and sets each event's
// `pull_request` to `https://github.com/richardkdrew/flight-recorder/pull/<number>` of the one pull request whose
// head branch, after its first `/`, is exactly the change's name: for an event with a delivery, its delivery's
// change; for an event with no delivery, the change of the delivery in the same project whose latest event at or
// before it (by time, then `seq`) is the latest. It is `null` when there is no such delivery, or no pull request
// or more than one matches.
//
// The fixture's pull requests: #17 feat/the-front-door, #21 feat/curated-export (with #22 feat/curated-export-v2
// and #23 docs/old/curated-export, which do not match), #5 and #9 both feat/reused-branch, #3 feat/ask-flight,
// #30 feat/tide-change (another project's change); none for no-pr-yet.

import { test } from "node:test";
import assert from "node:assert/strict";

import { EXPORTED_LABELS, GH_ARGS, PULL_REQUESTS, hex, prUrl } from "./fixtures/export.ts";
import { exportSetup, exportedEvents, exportTo, showE } from "./export-support.ts";

test("AC38 flight export runs exactly one command: gh pr list --repo richardkdrew/flight-recorder --state all --limit 1000 --json number,headRefName", async () => {
  const { log, out, env } = exportSetup();
  const run = await exportTo(out, log, { env });
  assert.equal(run.runs.length, 1, showE(run));
  assert.equal(run.runs[0]!.file, "gh", showE(run));
  assert.deepEqual(run.runs[0]!.args, GH_ARGS, showE(run));
  assert.equal(run.code, 0, showE(run));
});

const WHY: Record<string, string> = {
  a1: "its delivery's change has one pull request",
  N1: "a note after the-front-door's last event and before curated-export's first",
  N_TIE_BEFORE: "a note at the same time as curated-export's first event but before it in seq",
  b1: "its change matches feat/curated-export exactly, not feat/curated-export-v2 or docs/old/curated-export",
  N_TIE_AFTER: "a note at the same time as curated-export's first event and after it in seq",
  N2: "a note after events of another project, which do not count",
  c1: "two pull requests have its change's branch",
  N3: "a note under a change with two pull requests",
  d1: "no pull request has its change's branch",
  e1: "an event in a second folder of flight-recorder",
  N5: "a note in the second folder of flight-recorder, after its delivery's events",
  N0: "a note before any delivery of flight-recorder by time, though last in seq",
};

for (const label of EXPORTED_LABELS) {
  const n = PULL_REQUESTS[label]!;
  const expected = n === null ? null : prUrl(n);
  const why = WHY[label];
  test(`AC38 ${label}${why ? ` (${why})` : ""}: pull_request is ${expected === null ? "null" : expected}`, async () => {
    const { log, out, env } = exportSetup();
    const run = await exportTo(out, log, { env });
    assert.equal(run.code, 0, showE(run));
    const e = exportedEvents(out, run).find((x) => x.id === hex(label));
    assert.ok(e, `${label} is not in the export\n${showE(run)}`);
    assert.ok("pull_request" in e, `${label} has no pull_request key`);
    assert.equal(e.pull_request, expected);
  });
}
