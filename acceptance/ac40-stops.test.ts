// AC40: when `gh` is not found, exits non-zero, prints anything other than a JSON list of objects each with a
// whole-number `number` and a string `headRefName`, or runs for more than 60 seconds, `flight export` says
// `stopped: could not read the pull requests: ` and why on stderr and exits 1; when the log holds no event of
// `flight-recorder` it runs no command, says `nothing to export: the log holds no event of flight-recorder` on
// stderr and exits 1. In both cases a file already at <file> keeps its bytes, and when none was there none is
// created.
//
// The 60-second case is in ac40-gh-timeout.test.ts, so it runs alongside these.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";

import type { Event } from "./fixtures/events.ts";
import { EXPORT_EVENTS, NO_FR_EVENTS } from "./fixtures/export.ts";
import { exportSetup, exportTo, ghPrints, showE, type ExportRun, type Gh } from "./export-support.ts";
import { lines, sha256 } from "./support.ts";

const STOPPED = "stopped: could not read the pull requests: ";
const NOTHING = "nothing to export: the log holds no event of flight-recorder";
const EARLIER = '{"an":"earlier export, which must keep its bytes"}\n';

const GH_FAILS: [string, Gh][] = [
  ["gh is not found", { kind: "not_found" }],
  [
    "gh exits non-zero (though it printed a valid list)",
    { kind: "exited", code: 1, stdout: '[{"number":17,"headRefName":"feat/the-front-door"}]\n', stderr: "HTTP 401: Bad credentials\n" },
  ],
  ["gh prints text that is not JSON", ghPrints("Showing 3 of 3 pull requests\n")],
  ["gh prints nothing", ghPrints("")],
  ["gh prints a JSON object, not a list", ghPrints('{"number":17,"headRefName":"feat/the-front-door"}\n')],
  ["gh prints a list of numbers, not objects", ghPrints("[17,21]\n")],
  ["gh prints a number that is a string", ghPrints('[{"number":"17","headRefName":"feat/the-front-door"}]\n')],
  ["gh prints a number that is not whole", ghPrints('[{"number":17.5,"headRefName":"feat/the-front-door"}]\n')],
  ["gh prints an object with no headRefName", ghPrints('[{"number":17}]\n')],
  ["gh prints a headRefName that is not a string", ghPrints('[{"number":17,"headRefName":null}]\n')],
  ["gh prints an object with no number", ghPrints('[{"headRefName":"feat/the-front-door"}]\n')],
];

/** Runs the export with `gh` and the log's `events`, with or without a file already at <file>. */
async function stopped(events: readonly Event[], gh: Gh, earlier: boolean): Promise<{ run: ExportRun; out: string; before: string | null }> {
  const { log, out, env } = exportSetup(events);
  let before: string | null = null;
  if (earlier) {
    writeFileSync(out, EARLIER);
    before = sha256(out);
  }
  const run = await exportTo(out, log, { env, gh });
  return { run, out, before };
}

function assertFileAsBefore(out: string, before: string | null, run: ExportRun): void {
  if (before === null) assert.ok(!existsSync(out), `a file was created at <file>\n${showE(run)}`);
  else assert.equal(sha256(out), before, `the file already at <file> changed\n${showE(run)}`);
}

function assertSays(run: ExportRun, prefix: string, exact: boolean): void {
  const line = lines(run.stderr).find((l) => l.includes(prefix));
  assert.ok(line !== undefined, `stderr has no line with "${prefix}"\n${showE(run)}`);
  const said = line.slice(line.indexOf(prefix)).trimEnd();
  if (exact) assert.equal(said, prefix, showE(run));
  else assert.ok(said.length > prefix.length, `stderr does not say why: ${said}\n${showE(run)}`);
}

for (const [name, gh] of GH_FAILS) {
  for (const earlier of [false, true]) {
    const file = earlier ? "a file already at <file> keeps its bytes" : "no file is created";
    test(`AC40 when ${name}: '${STOPPED}' and why on stderr, exit 1, and ${file}`, async () => {
      const { run, out, before } = await stopped(EXPORT_EVENTS, gh, earlier);
      assert.equal(run.runs.length, 1, `gh should have been run once\n${showE(run)}`);
      assertSays(run, STOPPED, false);
      assert.equal(run.code, 1, showE(run));
      assert.ok(!run.stdout.includes("wrote "), `stdout says it wrote the file\n${showE(run)}`);
      assertFileAsBefore(out, before, run);
    });
  }
}

const EMPTY_LOGS: [string, readonly Event[]][] = [
  ["holds only other projects' events and a note with no project", NO_FR_EVENTS],
  ["holds no event at all", []],
];

for (const [name, events] of EMPTY_LOGS) {
  for (const earlier of [false, true]) {
    const file = earlier ? "a file already at <file> keeps its bytes" : "no file is created";
    test(`AC40 when the log ${name}: no command is run, '${NOTHING}' on stderr, exit 1, and ${file}`, async () => {
      const { run, out, before } = await stopped(events, { kind: "exited", code: 0, stdout: "[]\n", stderr: "" }, earlier);
      assert.equal(run.runs.length, 0, `a command was run\n${showE(run)}`);
      assertSays(run, NOTHING, true);
      assert.equal(run.code, 1, showE(run));
      assertFileAsBefore(out, before, run);
    });
  }
}
