// AC55: `flight prepare` sends no request, exits 1, leaves a file at <file> with its bytes and creates none, when:
// no file is at <data set>; a line of it is blank or only whitespace (but the empty text after a final newline),
// is not a JSON object with exactly the published keys in the published format with project flight-recorder, or
// repeats an earlier line's id; it holds no event; ANTHROPIC_API_KEY is unset; or <file> is <data set> itself.
// Given --log or --since, or not exactly two files, it exits 2 with the usage.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, linkSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import { jsonl, PREFIX, PREPARE_LINES } from "./fixtures/prepare.ts";
import { flightPrepare, prepareEnv, prepareSetup, showR, USAGE_LINE, type PrepareRun } from "./prepare-support.ts";
import { sha256 } from "./support.ts";

const EARLIER = '{"an": "earlier prepared file, which must keep its bytes"}\n';

const good = (): Record<string, unknown>[] => PREPARE_LINES.map((l) => structuredClone(l) as Record<string, unknown>);
const lineText = (l: Record<string, unknown>): string => jsonl([l]).slice(0, -1);
const text = (lines: readonly string[]): string => `${lines.join("\n")}\n`;
const goodLines = (): string[] => good().map(lineText);

/** The data set with line `n` (from 1) replaced by `replacement`. */
function withLine(n: number, replacement: string): string {
  const lines = goodLines();
  lines[n - 1] = replacement;
  return text(lines);
}

/** The data set with line `n`'s event changed by `change`. */
function withEvent(n: number, change: (e: Record<string, unknown>) => void): string {
  const lines = good();
  change(lines[n - 1]!);
  return text(lines.map(lineText));
}

type BadDataSet = { readonly name: string; readonly content: string; readonly line: number };

const BAD_LINES: BadDataSet[] = [
  { name: "a blank line between events", content: text([...goodLines().slice(0, 3), "", ...goodLines().slice(3)]), line: 4 },
  { name: "a whitespace-only line between events", content: text([...goodLines().slice(0, 2), " \t ", ...goodLines().slice(2)]), line: 3 },
  { name: "a whitespace-only last line, after a final newline", content: `${text(goodLines())}   `, line: PREPARE_LINES.length + 1 },
  { name: "a whitespace-only last line ending in a newline", content: `${text(goodLines())}  \n`, line: PREPARE_LINES.length + 1 },
  { name: "two newlines at the end", content: `${text(goodLines())}\n`, line: PREPARE_LINES.length + 1 },
  { name: "a file of one newline", content: "\n", line: 1 },
  { name: "a line that is not JSON", content: withLine(2, "{not json"), line: 2 },
  { name: "a line that is a JSON list, not an object", content: withLine(5, JSON.stringify([PREPARE_LINES[4]])), line: 5 },
  { name: "a line missing its pull_request key", content: withEvent(3, (e) => delete e.pull_request), line: 3 },
  { name: "a line missing its data key", content: withEvent(6, (e) => delete e.data), line: 6 },
  { name: "a line with an extra key", content: withEvent(4, (e) => (e.seq = 4)), line: 4 },
  { name: "a line of another project", content: withEvent(7, (e) => (e.project = "tide-tables")), line: 7 },
  { name: "a line whose project is a folder path", content: withEvent(1, (e) => (e.project = "/Users/x/Projects/flight-recorder")), line: 1 },
  { name: "a line whose project is null", content: withEvent(8, (e) => (e.project = null)), line: 8 },
  { name: "a line repeating an earlier line's id", content: withEvent(9, (e) => (e.id = PREPARE_LINES[2]!.id)), line: 9 },
  { name: "a line whose pull_request is on another repository", content: withEvent(2, (e) => (e.pull_request = "https://github.com/someone/else/pull/3")), line: 2 },
  { name: "a line whose pull_request is a number", content: withEvent(2, (e) => (e.pull_request = 3)), line: 2 },
  { name: "a line whose id is not 32 hex characters", content: withEvent(10, (e) => (e.id = "not-an-id")), line: 10 },
  { name: "a line whose delivery is not 32 hex characters", content: withEvent(10, (e) => (e.delivery = "D".repeat(32))), line: 10 },
  { name: "a line whose time is not a time", content: withEvent(11, (e) => (e.time = "yesterday")), line: 11 },
  { name: "a line whose type is not an orc event type", content: withEvent(1, (e) => (e.type = "something.else")), line: 1 },
  { name: "a line whose source is not orc@<commit>", content: withEvent(1, (e) => (e.source = "orc@main")), line: 1 },
  { name: "a line whose data is a string", content: withEvent(1, (e) => (e.data = "{}")), line: 1 },
];

async function refused(content: string, earlier: boolean, env?: Record<string, string>) {
  const setup = prepareSetup(content);
  let hash: string | null = null;
  if (earlier) {
    writeFileSync(setup.out, EARLIER);
    hash = sha256(setup.out);
  }
  const before = sha256(setup.dataSet);
  const run = await flightPrepare(["prepare", setup.dataSet, setup.out], { env: env ?? setup.env });
  return { ...setup, run, hash, before };
}

function assertRefused(r: { run: PrepareRun; out: string; hash: string | null; dataSet: string; before: string }, says: string): void {
  const { run } = r;
  assert.equal(run.requests.length, 0, `it sent a request\n${showR(run)}`);
  assert.equal(run.code, 1, showR(run));
  assert.ok(run.stderr.split("\n").includes(says), `stderr has no line "${says}"\n${showR(run)}`);
  if (r.hash === null) assert.ok(!existsSync(r.out), `a file was created at <file>\n${showR(run)}`);
  else assert.equal(sha256(r.out), r.hash, `the file already at <file> changed\n${showR(run)}`);
  if (existsSync(r.dataSet)) assert.equal(sha256(r.dataSet), r.before, "the data set's bytes changed");
}

for (const bad of BAD_LINES) {
  for (const earlier of [false, true]) {
    test(`AC55 ${bad.name}: stopped, line ${bad.line} is not an event of the published data set, exit 1${earlier ? ", an earlier file keeping its bytes" : ""}`, async () => {
      const r = await refused(bad.content, earlier);
      assertRefused(r, `stopped: ${r.dataSet} line ${bad.line} is not an event of the published data set`);
    });
  }
}

test("AC55 the fixture's data set itself is accepted (so the cases above fail for their one change)", async () => {
  const setup = prepareSetup();
  const run = await flightPrepare(["prepare", setup.dataSet, setup.out], { env: setup.env });
  assert.equal(run.code, 0, showR(run));
});

test("AC55 a line whose pull_request is null or on flight-recorder's repository is accepted", async () => {
  const lines = good();
  lines[0]!.pull_request = null;
  lines[1]!.pull_request = `${PREFIX}123`;
  const setup = prepareSetup(text(lines.map(lineText)));
  const run = await flightPrepare(["prepare", setup.dataSet, setup.out], { env: setup.env });
  assert.equal(run.code, 0, showR(run));
});

for (const earlier of [false, true]) {
  test(`AC55 no file at <data set>: flight: no data set at <data set>, exit 1${earlier ? ", an earlier file keeping its bytes" : ""}`, async () => {
    const dir = prepareSetup().dir;
    const missing = join(dir, "site", "data", "missing.jsonl");
    const out = join(dir, "prepared", "answers.json");
    let hash: string | null = null;
    if (earlier) {
      writeFileSync(out, EARLIER);
      hash = sha256(out);
    }
    const run = await flightPrepare(["prepare", missing, out], { env: prepareEnv(dir) });
    assertRefused({ run, out, hash, dataSet: missing, before: "" }, `flight: no data set at ${missing}`);
  });

  test(`AC55 an empty data set: nothing to prepare: <data set> holds no events, exit 1${earlier ? ", an earlier file keeping its bytes" : ""}`, async () => {
    const r = await refused("", earlier);
    assertRefused(r, `nothing to prepare: ${r.dataSet} holds no events`);
  });

  // AC106 replaces this case's line (cli-sign-in); support.ts gives every acceptance file an empty config folder, so no sign-in.
  test(`AC55 ANTHROPIC_API_KEY unset and no sign-in: AC106's line, exit 1${earlier ? ", an earlier file keeping its bytes" : ""}`, async () => {
    const setup = prepareSetup();
    const r = await refused(jsonl(PREPARE_LINES), earlier, prepareEnv(setup.dir, false));
    assertRefused(
      r,
      "flight: ANTHROPIC_API_KEY is not set and there is no Anthropic CLI sign-in; set ANTHROPIC_API_KEY or run ant auth login",
    );
  });
}

/** Runs prepare with <file> naming the data set some other way, and checks it is refused and unchanged. */
async function refusesItself(name: string, outFor: (dataSet: string, dir: string) => string): Promise<void> {
  const setup = prepareSetup();
  const before = sha256(setup.dataSet);
  const out = outFor(setup.dataSet, setup.dir);
  const run = await flightPrepare(["prepare", setup.dataSet, out], { env: setup.env });
  assert.equal(run.requests.length, 0, `${name}: it sent a request\n${showR(run)}`);
  assert.equal(run.code, 1, `${name}\n${showR(run)}`);
  assert.equal(sha256(setup.dataSet), before, `${name}: the data set's bytes changed`);
  assert.equal(sha256(out), before, `${name}: the file at <file> no longer holds the data set's bytes`);
}

test("AC55 <file> is <data set> itself, by the same path: refused, exit 1, the data set unchanged", async () => {
  await refusesItself("the same path", (dataSet) => dataSet);
});

test("AC55 <file> is <data set> itself, by another path that resolves to it: refused, exit 1, the data set unchanged", async () => {
  await refusesItself("a path through ..", (dataSet, dir) => join(dir, "site", "data", "..", "data", "events.jsonl"));
  await refusesItself("a relative path", (dataSet) => relative(process.cwd(), dataSet));
});

test("AC55 <file> is <data set> itself, as the same file on disk by a hard link: refused, exit 1, the data set unchanged", async () => {
  await refusesItself("a hard link", (dataSet, dir) => {
    mkdirSync(join(dir, "elsewhere"), { recursive: true });
    const link = join(dir, "elsewhere", "linked.jsonl");
    linkSync(dataSet, link);
    return link;
  });
});

test("AC55 <file> is <data set> itself, through a symbolic link: refused, exit 1, the data set unchanged", async () => {
  await refusesItself("a symbolic link", (dataSet, dir) => {
    mkdirSync(join(dir, "elsewhere"), { recursive: true });
    const link = join(dir, "elsewhere", "symlinked.jsonl");
    symlinkSync(dataSet, link);
    return link;
  });
});

const USAGE_CASES: [string, (dataSet: string, out: string) => string[]][] = [
  ["--log", (d, o) => ["prepare", d, o, "--log", o]],
  ["--since", (d, o) => ["prepare", d, o, "--since", "2026-11-01"]],
  ["one file", (d) => ["prepare", d]],
  ["no file", () => ["prepare"]],
  ["three files", (d, o) => ["prepare", d, o, `${o}.extra`]],
];

for (const [name, argv] of USAGE_CASES) {
  test(`AC55 flight prepare given ${name} exits 2 with the usage, sending nothing and writing nothing`, async () => {
    const setup = prepareSetup();
    const run = await flightPrepare(argv(setup.dataSet, setup.out), { env: setup.env });
    assert.equal(run.code, 2, showR(run));
    assert.equal(run.requests.length, 0, showR(run));
    assert.ok(run.stderr.includes(USAGE_LINE), `stderr does not hold the usage with "${USAGE_LINE}"\n${showR(run)}`);
    assert.ok(!existsSync(setup.out), `a file was created at <file>\n${showR(run)}`);
  });
}
