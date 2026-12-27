// Outcome 001 (docs/outcomes/001-a-plain-error-for-an-output-path-that-cannot-be-checked.md):
// 001.1 and 001.2: `flight export` and `flight prepare`, given a <file> under a folder that cannot be read or one
// that runs through a file, print one line on stderr that starts `flight: ` and names <file>, exit 1 and create no
// file; prepare sends no request to the model.
// 001.3: export still refuses the log and its -wal, -shm and -journal files, and prepare its data set.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, linkSync, mkdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import { exportSetup, exportTo, showE } from "./export-support.ts";
import { entriesUnder, prepareSetup, prepareTo, showR } from "./prepare-support.ts";
import { sha256 } from "./support.ts";

type BadPath = {
  readonly name: string;
  /** The error the system gives for the path. */
  readonly code: string;
  /** What the path goes through, made under `dir`, and the mode it has while the command runs. */
  readonly parent: (dir: string) => string;
  readonly mode: number;
};

const BAD_PATHS: readonly BadPath[] = [
  {
    name: "under a folder that cannot be read",
    code: "EACCES",
    parent: (dir) => {
      const locked = join(dir, "locked");
      mkdirSync(locked);
      return locked;
    },
    mode: 0o000,
  },
  {
    name: "that runs through a file",
    code: "ENOTDIR",
    parent: (dir) => {
      const notes = join(dir, "notes.txt");
      writeFileSync(notes, "notes\n");
      return notes;
    },
    mode: 0o600,
  },
];

type Outcome = { readonly code: number; readonly stderr: string };

/**
 * Runs a command with the bad path as its <file>, and gives the run, the path and what it created under `dir`.
 * An error the command throws, which the user would see as an uncaught exception, fails the test.
 */
async function runWith<R extends Outcome>(
  bad: BadPath,
  dir: string,
  command: (file: string) => Promise<R>,
): Promise<{ run: R; file: string; created: string[] }> {
  const parent = bad.parent(dir);
  const file = join(parent, "out.json");
  const before = new Set(entriesUnder(dir));
  chmodSync(parent, bad.mode);
  let run: R;
  try {
    // The system must refuse to check the path, or the test shows nothing (root can read every folder).
    assert.throws(() => statSync(file), { code: bad.code }, `the fixture's path does not give ${bad.code}`);
    run = await command(file).catch((error: unknown) =>
      assert.fail(`the command ended in an uncaught exception: ${String(error)}`),
    );
  } finally {
    // So that what is in the folder can be listed, and the folder removed when the test file ends.
    chmodSync(parent, 0o700);
  }
  return { run, file, created: entriesUnder(dir).filter((entry) => !before.has(entry)) };
}

/** The one line on stderr, `flight: ` first, that names `file`, and exit 1. */
function assertPlainError(run: Outcome, file: string, shown: string): void {
  assert.equal(run.code, 1, shown);
  assert.match(run.stderr, /^flight: [^\n]*\n$/, `stderr is not one line that starts "flight: "\n${shown}`);
  assert.ok(run.stderr.includes(file), `stderr does not name ${file}\n${shown}`);
}

// One test for both paths: before the build, the export already gives a path through a file a plain error when it
// comes to write (Node's `throwIfNoEntry: false` hides ENOTDIR too), so only the unreadable folder fails here.
test("001.1 flight export to a path under a folder that cannot be read, or that runs through a file: one flight: line naming <file>, exit 1, no file created", async () => {
  for (const bad of BAD_PATHS) {
    const { dir, log, env } = exportSetup();
    const { run, file, created } = await runWith(bad, dir, (out) => exportTo(out, log, { env }));
    const shown = `<file> is a path ${bad.name}\n${showE(run)}`;
    assertPlainError(run, file, shown);
    // SQLite may leave these two beside a log that is only read (AC42).
    const besideLog = [`${log}-wal`, `${log}-shm`].map((path) => relative(dir, path));
    assert.deepEqual(created.filter((entry) => !besideLog.includes(entry)), [], `it created files\n${shown}`);
  }
});

for (const bad of BAD_PATHS) {
  test(`001.2 flight prepare to a path ${bad.name}: one flight: line naming <file>, exit 1, no file created, no request`, async () => {
    const { dir, dataSet, env } = prepareSetup();
    const { run, file, created } = await runWith(bad, dir, (out) => prepareTo(dataSet, out, { env }));
    assert.equal(run.requests.length, 0, `it sent a request to the model\n${showR(run)}`);
    assertPlainError(run, file, showR(run));
    assert.deepEqual(created, [], `it created files\n${showR(run)}`);
  });
}

/** The ways <file> can name a file that must not be written over: its own path, or a link to it elsewhere. */
const NAMINGS: readonly { readonly name: string; readonly of: (target: string, dir: string) => string }[] = [
  { name: "by its path", of: (target) => target },
  {
    name: "by a hard link",
    of: (target, dir) => {
      const link = join(dir, "hard-link");
      linkSync(target, link);
      return link;
    },
  },
  {
    name: "by a symbolic link",
    of: (target, dir) => {
      const link = join(dir, "symbolic-link");
      symlinkSync(target, link);
      return link;
    },
  },
];

for (const naming of NAMINGS) {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    const what = suffix === "" ? "the event log" : `the log's ${suffix} file`;
    test(`001.3 flight export given ${what} ${naming.name} still refuses with today's line, exit 1, the file unchanged`, async () => {
      const { dir, log, env } = exportSetup();
      const target = `${log}${suffix}`;
      // The log is closed, so SQLite has left none of these; the command refuses before it opens the log.
      if (suffix !== "") writeFileSync(target, `the log's ${suffix} file\n`);
      const file = naming.of(target, dir);
      const before = sha256(target);
      const run = await exportTo(file, log, { env });
      assert.equal(
        run.stderr,
        `flight: ${file} is the event log or one of its files; flight export writes to another file and has left it unchanged\n`,
        showE(run),
      );
      assert.equal(run.code, 1, showE(run));
      assert.equal(sha256(target), before, `${what} changed`);
      assert.equal(sha256(file), before, "the file at <file> changed");
    });
  }

  test(`001.3 flight prepare given its data set ${naming.name} still refuses with today's line, exit 1, the file unchanged`, async () => {
    const { dir, dataSet, env } = prepareSetup();
    const file = naming.of(dataSet, dir);
    const before = sha256(dataSet);
    const run = await prepareTo(dataSet, file, { env });
    assert.equal(
      run.stderr,
      `flight: ${file} is the data set; flight prepare writes to another file and has left it unchanged\n`,
      showR(run),
    );
    assert.equal(run.code, 1, showR(run));
    assert.equal(sha256(dataSet), before, "the data set changed");
    assert.equal(sha256(file), before, "the file at <file> changed");
  });
}
