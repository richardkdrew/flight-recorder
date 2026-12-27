// AC94: On a commit that has exactly one tag of the form `v<major>.<minor>.<patch>`, with no uncommitted or untracked
// change, `make pack-core` writes `dist/core/flight-core-<version>.tgz`, `<version>` being the tag without its `v`
// (tag `v0.7.0` gives `flight-core-0.7.0.tgz`), and prints `packed dist/core/flight-core-<version>.tgz` on stdout; the
// tarball holds exactly `package/package.json`, `package/LICENSE`, `package/prompts/ask.md`, `package/prompts/propose.md`,
// `package/prompts/retro.md` (each prompt byte for byte the commit's), and one `.js` and one `.d.ts` under
// `package/dist/` for each `.ts` file in `packages/core/src/`; two runs on the same commit give byte-identical tarballs.
// Outcome 002 adds the factory catalogue's prompts beside those three, and the tarball holds them the same way.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { PACK_LIMIT_MS, corePrompts, expectedEntries, extract, git, packCore, repoCopy, show, tarList } from "./pack-support.ts";

const LIMIT = { timeout: 3 * PACK_LIMIT_MS };

test("AC94 make pack-core on a commit tagged v0.7.0 writes dist/core/flight-core-0.7.0.tgz and prints its packed line on stdout", LIMIT, async () => {
  const repo = repoCopy();
  git(repo, "tag", "v0.7.0");
  const ran = packCore(repo);
  assert.equal(ran.code, 0, show("make pack-core", ran));
  assert.ok(
    ran.stdout.split("\n").some((l) => l.trimEnd() === "packed dist/core/flight-core-0.7.0.tgz"),
    `stdout should have the line "packed dist/core/flight-core-0.7.0.tgz"\n${show("make pack-core", ran)}`,
  );
  assert.ok(existsSync(join(repo, "dist", "core", "flight-core-0.7.0.tgz")), `no dist/core/flight-core-0.7.0.tgz\n${show("make pack-core", ran)}`);
});

test("AC94 the version is the tag without its v, with a non-version tag beside it, as an annotated tag too", LIMIT, async () => {
  const repo = repoCopy();
  git(repo, "tag", "--annotate", "--message", "release 12.3.45", "v12.3.45");
  git(repo, "tag", "nightly");
  const ran = packCore(repo);
  assert.equal(ran.code, 0, show("make pack-core", ran));
  assert.ok(
    ran.stdout.split("\n").some((l) => l.trimEnd() === "packed dist/core/flight-core-12.3.45.tgz"),
    `stdout should have the line "packed dist/core/flight-core-12.3.45.tgz"\n${show("make pack-core", ran)}`,
  );
  assert.ok(existsSync(join(repo, "dist", "core", "flight-core-12.3.45.tgz")), show("make pack-core", ran));
});

test("AC94 the tarball holds exactly package.json, LICENSE, every core prompt byte for byte, and a .js and a .d.ts for each core source", LIMIT, async () => {
  const repo = repoCopy();
  git(repo, "tag", "v0.7.0");
  const ran = packCore(repo);
  assert.equal(ran.code, 0, show("make pack-core", ran));
  const tarball = join(repo, "dist", "core", "flight-core-0.7.0.tgz");
  assert.deepEqual(tarList(tarball), expectedEntries(repo), "the tarball's files");
  const dir = extract(tarball);
  for (const prompt of corePrompts(repo)) {
    const packed = readFileSync(join(dir, "package", "prompts", prompt));
    // The working tree is clean, so its prompt is the commit's.
    const committed = readFileSync(join(repo, "packages", "core", "prompts", prompt));
    assert.ok(packed.equals(committed), `prompts/${prompt} is not byte for byte the commit's`);
  }
});

test("AC94 two runs of make pack-core on the same commit give byte-identical tarballs", LIMIT, async () => {
  const repo = repoCopy();
  git(repo, "tag", "v0.7.0");
  const tarball = join(repo, "dist", "core", "flight-core-0.7.0.tgz");
  const first = packCore(repo);
  assert.equal(first.code, 0, show("the first make pack-core", first));
  const bytes = readFileSync(tarball);
  rmSync(join(repo, "dist"), { recursive: true, force: true });
  // A moment later, so any time written into the tarball would differ.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const second = packCore(repo);
  assert.equal(second.code, 0, show("the second make pack-core", second));
  assert.ok(readFileSync(tarball).equals(bytes), "the two tarballs differ");
});
