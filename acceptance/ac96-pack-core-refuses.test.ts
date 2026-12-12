// AC96: `make pack-core` on a commit with no tag of the form `v<major>.<minor>.<patch>`, on one with two such tags, or
// with an uncommitted or untracked change, exits non-zero, prints on stderr which of these stopped it, and creates no
// file under `dist/core/`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PACK_LIMIT_MS, filesUnder, git, packCore, repoCopy, show, type Ran } from "./pack-support.ts";

const LIMIT = { timeout: PACK_LIMIT_MS + 60_000 };

/** make pack-core failed, wrote nothing under dist/core/, and said something of its own on stderr. */
function assertRefused(repo: string, ran: Ran, what: string): string {
  assert.notEqual(ran.code, 0, `make pack-core should fail ${what}\n${show("make pack-core", ran)}`);
  assert.deepEqual(filesUnder(join(repo, "dist", "core")), [], `make pack-core ${what} created files under dist/core/`);
  assert.ok(!ran.stderr.includes("No rule to make target"), `there is no pack-core target\n${show("make pack-core", ran)}`);
  // Its own words: stderr without make's closing "Error" line.
  const own = ran.stderr
    .split("\n")
    .filter((l) => !/^make(\[\d+\])?: \*\*\*/.test(l))
    .join("\n")
    .trim();
  assert.ok(own !== "", `make pack-core ${what} printed nothing of its own on stderr\n${show("make pack-core", ran)}`);
  return own;
}

/** The copy, committed and tagged by `prepare`, then make pack-core run on it. */
function refusedWith(prepare: (repo: string) => void): { repo: string; ran: Ran } {
  const repo = repoCopy();
  prepare(repo);
  return { repo, ran: packCore(repo) };
}

test("AC96 make pack-core on a commit with no version tag, or two, exits non-zero, says which on stderr, and writes nothing", LIMIT, async () => {
  const untagged = refusedWith(() => {});
  const noTag = assertRefused(untagged.repo, untagged.ran, "on an untagged commit");
  assert.match(noTag, /tag/i, `stderr should say it stopped for want of a version tag\n${noTag}`);

  // Tags that are not v<major>.<minor>.<patch>, and a version tag on the commit before, are not this commit's version.
  const notVersions = refusedWith((repo) => {
    git(repo, "tag", "v0.6.0");
    appendFileSync(join(repo, "README.md"), "\nA later line.\n");
    git(repo, "commit", "--quiet", "--no-verify", "--all", "--message", "acceptance: a later commit");
    for (const tag of ["v1.2", "1.2.3", "v1.2.3-rc.1", "release"]) git(repo, "tag", tag);
  });
  const notVersion = assertRefused(notVersions.repo, notVersions.ran, "on a commit whose tags are not versions");
  assert.match(notVersion, /tag/i, `stderr should say it stopped for want of a version tag\n${notVersion}`);

  const two = refusedWith((repo) => {
    git(repo, "tag", "v1.0.0");
    git(repo, "tag", "v1.0.1");
  });
  const twoTags = assertRefused(two.repo, two.ran, "on a commit with two version tags");
  assert.match(twoTags, /tag/i, `stderr should say it stopped for two version tags\n${twoTags}`);
  assert.notEqual(twoTags, noTag, "two version tags and none should not be reported the same way");
  assert.notEqual(twoTags, notVersion, "two version tags and none should not be reported the same way");
});

test("AC96 make pack-core with an uncommitted or an untracked change exits non-zero, says so on stderr, and writes nothing", LIMIT, async () => {
  const edited = refusedWith((repo) => {
    git(repo, "tag", "v1.0.0");
    appendFileSync(join(repo, "README.md"), "\nAn uncommitted line.\n");
  });
  const uncommitted = assertRefused(edited.repo, edited.ran, "with an uncommitted change");
  assert.match(uncommitted, /uncommitted|untracked/i, `stderr should say it stopped for an uncommitted change\n${uncommitted}`);

  const staged = refusedWith((repo) => {
    git(repo, "tag", "v1.0.0");
    appendFileSync(join(repo, "packages", "core", "prompts", "ask.md"), "\nA staged line.\n");
    git(repo, "add", "packages/core/prompts/ask.md");
  });
  const stagedOnly = assertRefused(staged.repo, staged.ran, "with a staged but uncommitted change");
  assert.match(stagedOnly, /uncommitted|untracked/i, `stderr should say it stopped for an uncommitted change\n${stagedOnly}`);

  const added = refusedWith((repo) => {
    git(repo, "tag", "v1.0.0");
    writeFileSync(join(repo, "packages", "core", "src", "untracked-notes.ts"), "export const NOTE = 1;\n");
  });
  const untracked = assertRefused(added.repo, added.ran, "with an untracked file");
  assert.match(untracked, /uncommitted|untracked/i, `stderr should say it stopped for an untracked change\n${untracked}`);
});
