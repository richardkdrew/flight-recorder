// Outcome 002, criteria 5 and 8, which must still hold: `flight export` and `flight prepare` write the files they wrote
// before the core learnt the factory's catalogue, and `flight ask`, `flight retro` and `flight propose` send and print
// what they did on a log of orc's events, such as one `flight seed` writes, and on one with no events.
// (AC43 checks the synthetic data set's bytes, and AC108 to AC113 more of orc's facts.)

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { RUNS, type Snapshot } from "./orc-snapshot-support.ts";
import { PACK_LIMIT_MS, extract, filesUnder, git, packCore, repoCopy, show } from "./pack-support.ts";

const BEFORE = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "orc-before-factory.json"), "utf8")) as Record<keyof typeof RUNS, Snapshot>;

for (const name of ["flight prepare", "flight export"] as const) {
  test(`002.5 ${name} sends and writes what it did before, byte for byte`, async () => {
    assert.deepEqual(await RUNS[name](), BEFORE[name]);
  });
}

for (const name of ["flight ask on a seeded log", "flight ask on a log with no events", "flight retro on a seeded log", "flight propose on a seeded log"] as const) {
  test(`002.8 ${name} sends and prints what it did before, byte for byte`, async () => {
    assert.deepEqual(await RUNS[name](), BEFORE[name]);
  });
}

test("002.5 the core packed for the site's Worker holds every prompt its code reads", { timeout: 2 * PACK_LIMIT_MS }, () => {
  const repo = repoCopy();
  git(repo, "tag", "v0.7.0");
  const ran = packCore(repo);
  assert.equal(ran.code, 0, show("make pack-core", ran));
  const dir = join(extract(join(repo, "dist", "core", "flight-core-0.7.0.tgz")), "package");
  const code = filesUnder(join(dir, "dist"))
    .filter((f) => f.endsWith(".js"))
    .map((f) => readFileSync(join(dir, "dist", f), "utf8"));
  const read = [...new Set(code.flatMap((text) => [...text.matchAll(/["'`]\.\.\/prompts\/([\w-]+\.md)["'`]/g)].map((m) => m[1]!)))];
  assert.ok(read.includes("ask.md") && read.includes("retro.md"), `the packed code reads ${read.join(", ")}`);
  assert.deepEqual(read.filter((name) => !existsSync(join(dir, "prompts", name))), [], "prompts the packed code reads and the tarball does not hold");
});
