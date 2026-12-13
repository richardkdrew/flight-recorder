// AC101: In `package-lock.json`, every entry whose key ends in `node_modules/cross-spawn` has a `version` of 7.1.1 or
// later, and no entry whose key ends in `node_modules/minimatch` has a `version` from 11.0.6 to 11.0.9 inclusive.
// AC102: Every entry in `package-lock.json` whose key ends in `node_modules/cross-spawn` or `node_modules/minimatch` is
// marked `"dev": true`, so neither package is installed in `dist/flight` or packed in the core's tarball.
//
// Both read `package-lock.json` as JSON, through its `packages` keys and their `version` and `dev` fields. Neither runs
// npm or needs the network.

import { test } from "node:test";
import assert from "node:assert/strict";

import { readRootFile } from "./front-door-support.ts";

type LockEntry = { version?: unknown; dev?: unknown };

/** The lockfile's `packages` map: each key with its entry. */
function lockEntries(): [string, LockEntry][] {
  const lock = JSON.parse(readRootFile("package-lock.json")) as { packages?: unknown };
  assert.ok(
    lock.packages !== null && typeof lock.packages === "object",
    "package-lock.json has no `packages` object",
  );
  return Object.entries(lock.packages as Record<string, LockEntry>);
}

/** The entries whose key ends in `node_modules/<name>`. */
function entriesOf(name: string): [string, LockEntry][] {
  return lockEntries().filter(([key]) => key.endsWith(`node_modules/${name}`));
}

type Version = { core: [number, number, number]; prerelease: boolean };

function parseVersion(key: string, value: unknown): Version {
  assert.equal(typeof value, "string", `${key} has no string \`version\` (it has ${JSON.stringify(value)})`);
  const match = /^(\d+)\.(\d+)\.(\d+)(-[^+]+)?(\+.*)?$/.exec(value as string);
  assert.ok(match, `${key} has the version ${JSON.stringify(value)}, which is not a semver version`);
  return { core: [Number(match[1]), Number(match[2]), Number(match[3])], prerelease: match[4] !== undefined };
}

/** Negative when a is before b, zero when they are the same release, positive when a is after b (semver precedence). */
function compare(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) {
    const diff = a.core[i]! - b.core[i]!;
    if (diff !== 0) return diff;
  }
  if (a.prerelease === b.prerelease) return 0;
  return a.prerelease ? -1 : 1;
}

const release = (major: number, minor: number, patch: number): Version => ({
  core: [major, minor, patch],
  prerelease: false,
});

test("AC101 every cross-spawn entry in package-lock.json has a version of 7.1.1 or later", () => {
  const tooOld = entriesOf("cross-spawn")
    .filter(([key, entry]) => compare(parseVersion(key, entry.version), release(7, 1, 1)) < 0)
    .map(([key, entry]) => `${key} ${String(entry.version)}`);
  assert.deepEqual(tooOld, [], `cross-spawn entries before 7.1.1: ${tooOld.join(", ")}`);
});

test("AC101 no minimatch entry in package-lock.json has a version from 11.0.6 to 11.0.9 inclusive", () => {
  const inRange = entriesOf("minimatch")
    .filter(([key, entry]) => {
      const version = parseVersion(key, entry.version);
      return compare(version, release(11, 0, 6)) >= 0 && compare(version, release(11, 0, 9)) <= 0;
    })
    .map(([key, entry]) => `${key} ${String(entry.version)}`);
  assert.deepEqual(inRange, [], `minimatch entries from 11.0.6 to 11.0.9: ${inRange.join(", ")}`);
});

for (const name of ["cross-spawn", "minimatch"]) {
  test(`AC102 every ${name} entry in package-lock.json is marked "dev": true`, () => {
    const notDev = entriesOf(name)
      .filter(([, entry]) => entry.dev !== true)
      .map(([key, entry]) => `${key} (dev: ${JSON.stringify(entry.dev)})`);
    assert.deepEqual(notDev, [], `${name} entries not marked "dev": true: ${notDev.join(", ")}`);
  });
}
