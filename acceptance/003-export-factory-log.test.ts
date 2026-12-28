// Outcome 003, criterion 1: with no --log, `flight export <file>` reads the factory's log and writes the events of the
// project flight-recorder whose type the factory's catalogue writes, in the log's order, and no other; and the usage text
// and README say which log it reads.
// With --log, a log that holds factory events is exported the same way: the log chooses its catalogue (ADR 0016).

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

import { EXPORT_EVENTS } from "./fixtures/export.ts";
import { EXPORT_LOG, LEFT_OUT, PUBLISHED, PUBLISHED_EVENTS } from "./fixtures/factory-export.ts";
import { canonical, exported, exportedEvents, exportedLines, exportEnv, exportTo, flightExport, showE } from "./export-support.ts";
import { exportByDefault, exportOf, factoryPlace, NO_GH } from "./factory-export-support.ts";
import { readRootFile } from "./front-door-support.ts";
import { flight, lines, makeLog, show, tempDir } from "./support.ts";

const STATES = [
  { name: "XDG_STATE_HOME set", xdg: (dir: string) => join(dir, "state"), state: (dir: string) => join(dir, "state") },
  { name: "XDG_STATE_HOME unset", xdg: () => undefined, state: (dir: string) => join(dir, "home", ".local", "state") },
  { name: "XDG_STATE_HOME empty", xdg: () => "", state: (dir: string) => join(dir, "home", ".local", "state") },
] as const;

function place(how: (typeof STATES)[number]) {
  const dir = tempDir();
  const env: Record<string, string> = { HOME: join(dir, "home"), PATH: process.env.PATH ?? "" };
  const xdg = how.xdg(dir);
  if (xdg !== undefined) env.XDG_STATE_HOME = xdg;
  mkdirSync(join(dir, "home"));
  const state = how.state(dir);
  return { env, out: join(dir, "events.jsonl"), factoryLog: join(state, "factory", "events.db"), orcLog: join(state, "orc", "events.db") };
}

const EXPECTED_IDS = PUBLISHED_EVENTS.map((e) => e.id);

for (const how of STATES) {
  test(`003.1 flight export with no --log and ${how.name} writes the factory's log's events, not orc's, though orc's log is there`, async () => {
    const { env, out, factoryLog, orcLog } = place(how);
    makeLog(factoryLog, EXPORT_LOG);
    makeLog(orcLog, EXPORT_EVENTS);
    const run = await flightExport(["export", out], { env, gh: NO_GH });
    assert.equal(run.code, 0, showE(run));
    assert.deepEqual(exportedEvents(out, run).map((e) => e.id), EXPECTED_IDS, `the events should be ${factoryLog}'s`);
  });

  test(`003.1 flight export with no --log, ${how.name} and no factory log exits 1 naming the factory's path, though orc's log is there, and writes nothing`, async () => {
    const { env, out, factoryLog, orcLog } = place(how);
    makeLog(orcLog, EXPORT_EVENTS);
    const run = await flightExport(["export", out], { env });
    assert.equal(run.code, 1, showE(run));
    assert.ok(run.stderr.includes(`no event log at ${factoryLog}`), `stderr should say "no event log at ${factoryLog}"\n${showE(run)}`);
    assert.equal(existsSync(out), false, `it wrote ${out}`);
    assert.equal(existsSync(dirname(factoryLog)), false, `it made ${dirname(factoryLog)}`);
  });
}

test("003.1 the export holds every event of flight-recorder that the factory's catalogue writes, in the log's order, not in time's", async () => {
  assert.deepEqual((await exportOf(EXPORT_LOG)).map((l) => l.id), EXPECTED_IDS);
});

test("003.1 the export holds no event of another project, of an eval, of a type the factory no longer writes, of an unknown type or of orc's", async () => {
  const held = new Set((await exportOf(EXPORT_LOG)).map((l) => l.id));
  assert.deepEqual(LEFT_OUT.filter((e) => held.has(e.id)).map((e) => `${e.type} of ${String(e.project)}`), []);
});

test("003.1 each line has project flight-recorder, and change, delivery, id, source, time and type as the log holds them, in the published format", async () => {
  const at = factoryPlace(EXPORT_LOG);
  const { run, lines: written } = await exportByDefault(at);
  assert.equal(written.length, PUBLISHED_EVENTS.length, showE(run));
  for (const [i, { id, time, type, change, delivery, source }] of PUBLISHED_EVENTS.entries()) {
    const { data: _data, pull_request: _pullRequest, ...rest } = written[i]!;
    assert.deepEqual(rest, { id, time, type, change, delivery, source, project: PUBLISHED });
    assert.ok("data" in written[i]! && "pull_request" in written[i]!, `${type} ${id} has no data or no pull_request`);
  }
  for (const line of exportedLines(at.out, run)) assert.equal(line, canonical(JSON.parse(line)), "a line is not written with sorted keys and no spaces");
});

test("003.1 flight export --log on a log of the factory's writes what it writes with no --log", async () => {
  const at = factoryPlace(EXPORT_LOG);
  const { run } = await exportByDefault(at);
  const named = join(at.dir, "published", "named.jsonl");
  const again = await exportTo(named, at.log, { env: exportEnv(tempDir()), gh: NO_GH });
  assert.equal(again.code, 0, showE(again));
  assert.equal(again.runs.length, 0, showE(again));
  assert.equal(exported(named, again), exported(at.out, run));
});

const FACTORYS_LOG = /factory's (?:own )?(?:event )?log|factory\/events\.db/i;

/** The usage text's entry for `export`, on one line: from its line up to the next command's. */
async function exportEntry(): Promise<string> {
  const run = await flight(["export", "--help"], { env: exportEnv(tempDir()) });
  assert.equal(run.code, 0, show(run));
  const all = lines(run.stdout);
  const start = all.findIndex((l) => l.startsWith("  export "));
  assert.ok(start >= 0, `the usage text has no entry for export\n${show(run)}`);
  const rest = all.slice(start + 1);
  const end = rest.findIndex((l) => !/^ {3,}\S/.test(l));
  return [all[start]!, ...(end === -1 ? rest : rest.slice(0, end))].join(" ").replace(/\s+/g, " ");
}

test("003.1 the usage text's entry for export says it reads the factory's log, and no longer that it reads orc's by default", async () => {
  const entry = await exportEntry();
  assert.match(entry, FACTORYS_LOG);
  assert.doesNotMatch(entry, /by default[^.;]*orc\/events\.db/i);
});

test("003.1 README.md says flight export reads the factory's log, and no longer that it reads orc's", () => {
  const all = lines(readRootFile("README.md"));
  const about = all.filter((l) => l.includes("flight export"));
  assert.ok(about.some((l) => FACTORYS_LOG.test(l)), `no line says flight export reads the factory's log:\n${about.join("\n")}`);
  const stale = about.filter((l) => /`flight export` reads (?:the log of orc|orc's)/.test(l) && !l.includes("--log"));
  assert.deepEqual(stale, []);
});
