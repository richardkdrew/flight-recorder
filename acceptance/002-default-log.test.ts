// Outcome 002, criterion 1: with no --log, `flight ask`, `flight retro` and `flight propose` read
// `$XDG_STATE_HOME/factory/events.db`, or `~/.local/state/factory/events.db` when that is not set (or is empty),
// and their usage text says so.
// Criterion 5, for the default log: `flight export` still reads orc's log, `$XDG_STATE_HOME/orc/events.db`.
//
// Every run has both logs in place, holding different events, so reading the wrong one shows. Both hold orc's
// events, since this criterion is about where the log is, not what is counted in it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Event } from "./fixtures/events.ts";
import { E9, EVENTS } from "./fixtures/events.ts";
import { EXPORT_EVENTS } from "./fixtures/export.ts";
import { GOOD, PROPOSE_EVENTS, RETRO_REPLY, proposalReply } from "./fixtures/propose.ts";
import { answer, notEnoughData, toolUse } from "./fixtures/replies.ts";
import { RANGE, RANGE_EVENTS, heading, onlyDeliveries } from "./fixtures/retro.ts";
import { exported, exportEnv, flightExport, showE } from "./export-support.ts";
import { hasProposal, propose, showP } from "./propose-support.ts";
import { changeHeadings, retro } from "./retro-support.ts";
import { API_KEY, flight, lines, makeLog, show, tempDir, toolResultTexts, type Run } from "./support.ts";

/** The ways XDG_STATE_HOME can be given, and the state folder each one means. */
const STATES = [
  { name: "XDG_STATE_HOME set", xdg: (dir: string) => join(dir, "state"), state: (dir: string) => join(dir, "state") },
  { name: "XDG_STATE_HOME unset", xdg: () => undefined, state: (dir: string) => join(dir, "home", ".local", "state") },
  { name: "XDG_STATE_HOME empty", xdg: () => "", state: (dir: string) => join(dir, "home", ".local", "state") },
] as const;

type Place = { dir: string; env: Record<string, string>; factoryLog: string; orcLog: string };

function place(how: (typeof STATES)[number]): Place {
  const dir = tempDir();
  const home = join(dir, "home");
  mkdirSync(home);
  const env: Record<string, string> = { ANTHROPIC_API_KEY: API_KEY, HOME: home, PATH: process.env.PATH ?? "" };
  const xdg = how.xdg(dir);
  if (xdg !== undefined) env.XDG_STATE_HOME = xdg;
  const state = how.state(dir);
  return { dir, env, factoryLog: join(state, "factory", "events.db"), orcLog: join(state, "orc", "events.db") };
}

/** What the log a command must not read holds: one accepted change, which none of the expected results has. */
const OTHER_EVENTS: readonly Event[] = onlyDeliveries(RANGE.first);

for (const how of STATES) {
  test(`002.1 flight ask with no --log and ${how.name} reads the factory's log, not orc's`, async () => {
    const { env, factoryLog, orcLog } = place(how);
    makeLog(factoryLog, EVENTS);
    makeLog(orcLog, OTHER_EVENTS);
    const text = "002.1-ASK: one friction note so far.";
    const run = await flight(["ask", "What friction was noted?"], {
      env,
      replies: [toolUse("find_events", { type: "orc.friction.noted.v1" }), answer(text, [E9])],
    });
    assert.equal(run.code, 0, show(run));
    assert.ok(toolResultTexts(run.requests).some((t) => t.includes(E9)), `the tool result did not come from ${factoryLog}\n${show(run)}`);
    assert.ok(run.stdout.includes(text), show(run));
    assert.ok(lines(run.stdout).includes(`cited: ${E9}`), show(run));
  });

  test(`002.1 flight retro with no --log and ${how.name} reads the factory's log, not orc's`, async () => {
    const { env, factoryLog, orcLog } = place(how);
    makeLog(factoryLog, RANGE_EVENTS);
    makeLog(orcLog, OTHER_EVENTS);
    const run = await retro([], { env, replies: [notEnoughData("more accepted changes")] });
    assert.equal(run.code, 0, show(run));
    assert.deepEqual(
      changeHeadings(run.stdout),
      [RANGE.second, RANGE.third, RANGE.fifth, RANGE.reopened, RANGE.sixth].map(heading),
      `the sections should come from ${factoryLog}\n${show(run)}`,
    );
  });

  test(`002.1 flight propose with no --log and ${how.name} reads the factory's log, not orc's`, async () => {
    const { env, factoryLog, orcLog } = place(how);
    makeLog(factoryLog, PROPOSE_EVENTS);
    makeLog(orcLog, OTHER_EVENTS);
    const options = { env, answer: "n" };
    const run = await propose([], { ...options, replies: [RETRO_REPLY, proposalReply(GOOD)] });
    assert.equal(run.code, 0, showP(run));
    assert.ok(hasProposal(run.stdout), `the proposal should be drafted from ${factoryLog}\n${showP(run)}`);
    const named = await propose(["--log", factoryLog], { ...options, replies: [RETRO_REPLY, proposalReply(GOOD)] });
    assert.equal(run.stdout, named.stdout, `it should print what --log ${factoryLog} prints`);
  });

  for (const [command, args] of [
    ["ask", ["ask", "What friction was noted?"]],
    ["retro", ["retro"]],
    ["propose", ["propose"]],
  ] as const) {
    test(`002.1 flight ${command} with no --log, ${how.name} and no factory log exits 1 naming the factory's path, though orc's log is there`, async () => {
      const { env, factoryLog, orcLog } = place(how);
      makeLog(orcLog, EVENTS);
      const run = await flight([...args], { env });
      assert.equal(run.code, 1, show(run));
      assert.ok(run.stderr.includes(`no event log at ${factoryLog}`), `stderr should say "no event log at ${factoryLog}"\n${show(run)}`);
      assert.equal(run.requests.length, 0, `no request should reach the model\n${show(run)}`);
      assert.equal(existsSync(factoryLog), false, `a file was created at ${factoryLog}`);
    });
  }

  test(`002.5 flight export with no --log and ${how.name} still reads orc's log, not the factory's`, async () => {
    const { dir, env, factoryLog, orcLog } = place(how);
    makeLog(orcLog, EXPORT_EVENTS);
    makeLog(factoryLog, OTHER_EVENTS);
    const byDefault = join(dir, "default.jsonl");
    const byName = join(dir, "named.jsonl");
    const run = await flightExport(["export", byDefault], { env });
    assert.equal(run.code, 0, showE(run));
    const named = await flightExport(["export", byName, "--log", orcLog], { env });
    assert.equal(named.code, 0, showE(named));
    assert.ok(exported(byName, named).length > 0, "the export is empty");
    assert.equal(exported(byDefault, run), exported(byName, named), `it should write what --log ${orcLog} writes`);
  });

  test(`002.5 flight export with no --log, ${how.name} and no orc log exits 1 naming orc's path, though the factory's log is there`, async () => {
    const { dir, env, factoryLog, orcLog } = place(how);
    makeLog(factoryLog, EXPORT_EVENTS);
    const out = join(dir, "events.jsonl");
    const run = await flightExport(["export", out], { env });
    assert.equal(run.code, 1, showE(run));
    assert.ok(run.stderr.includes(`no event log at ${orcLog}`), `stderr should say "no event log at ${orcLog}"\n${showE(run)}`);
    assert.equal(existsSync(out), false, `it wrote ${out}`);
    assert.equal(existsSync(dirname(orcLog)), false, `it made ${dirname(orcLog)}`);
  });
}

const FACTORY_PATHS = ["$XDG_STATE_HOME/factory/events.db", "~/.local/state/factory/events.db"];

function assertNamesTheFactorysLog(usage: string, run: Run): void {
  for (const path of FACTORY_PATHS) assert.ok(usage.includes(path), `the usage text does not hold ${path}\n${show(run)}`);
}

/** The usage text's entry for `command`: from its line, two spaces and the command, up to the next command's. */
function usageEntry(usage: string, command: string): string {
  const all = lines(usage);
  const start = all.findIndex((l) => l.startsWith(`  ${command} `));
  assert.ok(start >= 0, `the usage text has no entry for ${command}:\n${usage}`);
  const rest = all.slice(start + 1);
  const end = rest.findIndex((l) => !/^ {3,}\S/.test(l));
  return [all[start]!, ...(end === -1 ? rest : rest.slice(0, end))].join("\n");
}

for (const command of ["ask", "retro", "propose"]) {
  test(`002.1 flight ${command} --help says it reads the factory's log by default, and where it is`, async () => {
    const run = await flight([command, "--help"], { env: exportEnv(tempDir()) });
    assert.equal(run.code, 0, show(run));
    assertNamesTheFactorysLog(run.stdout, run);
    assert.ok(!usageEntry(run.stdout, command).includes("orc/events.db"), `${command}'s entry still names orc's log\n${show(run)}`);
  });
}

for (const argv of [["ask"], ["retro", "extra"], ["propose", "extra"]]) {
  test(`002.1 the usage flight ${argv.join(" ")} prints with its usage error names the factory's log`, async () => {
    const run = await flight(argv, { env: exportEnv(tempDir()) });
    assert.equal(run.code, 2, show(run));
    assertNamesTheFactorysLog(run.stderr, run);
  });
}

test("002.1 the usage text's entry for export says it reads orc's log, $XDG_STATE_HOME/orc/events.db", async () => {
  const run = await flight(["export", "--help"], { env: exportEnv(tempDir()) });
  assert.equal(run.code, 0, show(run));
  const entry = usageEntry(run.stdout, "export");
  assert.ok(entry.includes("$XDG_STATE_HOME/orc/events.db"), `export's entry does not hold $XDG_STATE_HOME/orc/events.db:\n${entry}`);
});
