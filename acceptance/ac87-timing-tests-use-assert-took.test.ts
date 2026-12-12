// AC87: each of the eight timing tests checks its run's time only through assertTook, with the bounds it had
// before, and none reads a run's `seconds` itself. The files are read as they are now, as text, and each call's
// bounds are put to assertTook to show they hold a run that was not paused as the old comparison did.

import { test } from "node:test";
import assert, { AssertionError } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { assertTook, ROOT } from "./support.ts";

type Bounds = { atLeast?: number; under: number };

const DEFAULT_TIMEOUT: Bounds = { atLeast: 115, under: 160 };
const GH_TIMEOUT: Bounds = { atLeast: 58, under: 100 };
const TWO_SECONDS: Bounds = { atLeast: 1.8, under: 30 };
const LATE_REPLY: Bounds = { under: 5.5 };

/** A file whose one test times its run. */
const ONE_TEST: ReadonlyArray<readonly [string, Bounds]> = [
  ["ac5-default-timeout.test.ts", DEFAULT_TIMEOUT],
  ["ac13-default-timeout.test.ts", DEFAULT_TIMEOUT],
  ["ac19-default-timeout.test.ts", DEFAULT_TIMEOUT],
  ["ac23-gh-timeout.test.ts", GH_TIMEOUT],
  ["ac40-gh-timeout.test.ts", GH_TIMEOUT],
];

/** A file with a 2-second timeout test (a model that never replies) and a test of a reply that arrives after 6 seconds. */
const TWO_TESTS = ["ac5-limits.test.ts", "ac13-withheld.test.ts", "ac19-withheld.test.ts"];

function source(file: string): string {
  return readFileSync(join(ROOT, "acceptance", file), "utf8");
}

type Call = { text: string; target: string; bounds: Record<string, number> };

/** Every `assertTook(...)` call in `text`, with its first argument and its bounds' numbers. */
function assertTookCalls(text: string): Call[] {
  const calls: Call[] = [];
  for (const match of text.matchAll(/assertTook\s*\(\s*([\w.]+)\s*,\s*\{([^{}]*)\}\s*,?\s*\)/g)) {
    const bounds: Record<string, number> = {};
    for (const pair of match[2]!.matchAll(/(\w+)\s*:\s*([\d_.]+)/g)) bounds[pair[1]!] = Number(pair[2]!.replaceAll("_", ""));
    calls.push({ text: match[0], target: match[1]!, bounds });
  }
  return calls;
}

/** How many times `assertTook` is named in `text`, other than in an import. */
function assertTookMentions(text: string): number {
  const withoutImports = text.replace(/^import[\s\S]*?from\s+"[^"]+";$/gm, "");
  return [...withoutImports.matchAll(/\bassertTook\b/g)].length;
}

/** The text of each `test(...)` in `text`, from its `test(` to the next one. */
function testBlocks(text: string): string[] {
  const starts = [...text.matchAll(/^\s*test\(/gm)].map((m) => m.index);
  return starts.map((start, i) => text.slice(start, starts[i + 1] ?? text.length));
}

function assertImportsAssertTook(file: string, text: string): void {
  const imports = [...text.matchAll(/^import\s*\{([^}]*)\}\s*from\s*"\.\/support\.ts";$/gm)].map((m) => m[1]!);
  assert.ok(
    imports.some((names) => names.split(",").some((n) => n.trim() === "assertTook")),
    `${file} should import assertTook from "./support.ts"`,
  );
}

function assertNoSeconds(file: string, text: string): void {
  const reads = text.split("\n").filter((line) => /\.seconds\b|\[\s*["'`]seconds["'`]\s*\]|\{[^}]*\bseconds\b[^}]*\}\s*=/.test(line));
  assert.deepEqual(reads, [], `${file} reads a run's seconds itself`);
}

/** A run that was never paused: its clock time and its awake time are the same. */
function ran(seconds: number): { seconds: number; awakeSeconds: number } {
  return { seconds, awakeSeconds: seconds };
}

/** That the check with `bounds` still holds a run that was not paused to the bounds as before: seconds >= atLeast, seconds < under. */
function assertBoundsHoldAsBefore(file: string, bounds: Bounds): void {
  const inside = bounds.atLeast === undefined ? bounds.under - 0.1 : bounds.atLeast;
  assert.doesNotThrow(() => assertTook(ran(inside), bounds), `${file}: a run of ${inside} seconds should pass ${JSON.stringify(bounds)}`);
  assert.throws(() => assertTook(ran(bounds.under), bounds), AssertionError, `${file}: a run of ${bounds.under} seconds should fail ${JSON.stringify(bounds)}`);
  if (bounds.atLeast !== undefined) {
    const early = bounds.atLeast - 0.1;
    assert.throws(() => assertTook(ran(early), bounds), AssertionError, `${file}: a run of ${early} seconds should fail ${JSON.stringify(bounds)}`);
  }
}

function assertOneCall(file: string, block: string, bounds: Bounds): void {
  const calls = assertTookCalls(block);
  assert.equal(calls.length, 1, `${file}: the test should call assertTook once, with ${JSON.stringify(bounds)}\n${block}`);
  assert.equal(calls[0]!.target, "run", `${file}: assertTook should check the run: ${calls[0]!.text}`);
  assert.deepEqual(calls[0]!.bounds, bounds, `${file}: ${calls[0]!.text} should have the bounds ${JSON.stringify(bounds)}`);
  assertBoundsHoldAsBefore(file, bounds);
}

for (const [file, bounds] of ONE_TEST) {
  test(`AC87 ${file} checks its run's time only through assertTook(run, ${JSON.stringify(bounds)}) and reads no seconds`, () => {
    const text = source(file);
    assertImportsAssertTook(file, text);
    assertNoSeconds(file, text);
    const blocks = testBlocks(text);
    assert.equal(blocks.length, 1, `${file} should hold one test`);
    assertOneCall(file, blocks[0]!, bounds);
    assert.equal(assertTookMentions(text), 1, `${file} should name assertTook only in its one call`);
  });
}

for (const file of TWO_TESTS) {
  test(`AC87 ${file} checks the 2-second timeout with ${JSON.stringify(TWO_SECONDS)} and the late reply with ${JSON.stringify(LATE_REPLY)}, and reads no seconds`, () => {
    const text = source(file);
    assertImportsAssertTook(file, text);
    assertNoSeconds(file, text);
    const blocks = testBlocks(text);
    const hang = blocks.filter((b) => /\bHANG\b/.test(b) && /timeoutSeconds:\s*2\b/.test(b));
    const late = blocks.filter((b) => /delayed\(\s*6_?000\b/.test(b));
    assert.equal(hang.length, 1, `${file} should hold one 2-second timeout test with a model that never replies`);
    assert.equal(late.length, 1, `${file} should hold one test of a reply that arrives after 6 seconds`);
    assertOneCall(file, hang[0]!, TWO_SECONDS);
    assertOneCall(file, late[0]!, LATE_REPLY);
    assert.equal(assertTookMentions(text), 2, `${file} should name assertTook only in those two calls`);
  });
}
