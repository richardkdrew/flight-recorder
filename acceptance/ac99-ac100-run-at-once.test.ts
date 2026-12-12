// AC99-AC100: `acceptance/run <file> ...` starts every test file it is given at the same time, and a failing test
// still fails the run and is named (docs/specs/parallel-acceptance-tests.md).
//
// The planted files are `.test.mjs` files in a temporary folder outside the repository. AC99's wait on a timer
// because the time the run takes is what is measured (the spec's Standards).
//
// The child run is given a guard through NODE_OPTIONS: a test process the runner starts for one of the
// repository's own acceptance files exits at once. So a run that ignores the files it is given, or adds the
// repository's files to them, fails in seconds instead of running the whole suite, and this file, inside itself.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";

import { assertTook, ROOT, stopwatch, tempDir, type Timing } from "./support.ts";

const RUN = join(ROOT, "acceptance", "run");

/** What the guard prints when it stops one of the repository's own acceptance files. */
const GUARD_MARK = "acceptance-guard: the run started the repository's own acceptance file";

/** The longest a child run may take before it is stopped: a real run of these files takes about 20 seconds. */
const DEADLINE_MS = 50_000;

type ChildRun = { code: number | null; signal: string | null; stdout: string; stderr: string; killed: boolean } & Timing;

/** Writes the guard into `dir` and returns its path. */
function plantGuard(dir: string): string {
  const path = join(dir, "guard.mjs");
  writeFileSync(
    path,
    `import { realpathSync } from "node:fs";
const own = realpathSync(${JSON.stringify(join(ROOT, "acceptance"))}) + "/";
let file = "";
try {
  file = process.argv[1] ? realpathSync(process.argv[1]) : "";
} catch {}
if (process.env.NODE_TEST_CONTEXT && file.startsWith(own)) {
  process.stderr.write(${JSON.stringify(GUARD_MARK)} + " " + file + "\\n");
  process.exit(1);
}
`,
  );
  return path;
}

/** Writes a `.test.mjs` file holding one test named `name` with `body` as its function, and returns its path. */
function plantTest(dir: string, file: string, name: string, body: string): string {
  const path = join(dir, file);
  writeFileSync(path, `import { test } from "node:test";\n\ntest(${JSON.stringify(name)}, ${body});\n`);
  return path;
}

/** Runs `acceptance/run <files>` from the repository's root, timed, stopping it after DEADLINE_MS. */
function acceptanceRun(files: string[], guard: string): Promise<ChildRun> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    // The test runner's own markers would make the child's `node --test` act as one of its test processes.
    if (value !== undefined && !key.startsWith("NODE_TEST")) env[key] = value;
  }
  env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ""} --import=${guard}`.trim();

  return new Promise((resolvePromise, reject) => {
    const watch = stopwatch();
    const child = spawn(RUN, files, { cwd: ROOT, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let killed = false;
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    const timer = setTimeout(() => {
      killed = true;
      try {
        process.kill(-child.pid!, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }, DEADLINE_MS);
    child.on("error", (error) => {
      clearTimeout(timer);
      watch.stop();
      reject(error);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolvePromise({ code, signal, stdout, stderr, killed, ...watch.stop() });
    });
  });
}

function show(run: ChildRun): string {
  const how = run.killed ? `stopped after ${DEADLINE_MS / 1000} seconds` : `exit ${String(run.code)}${run.signal ? ` (${run.signal})` : ""}`;
  return `${how}\n--- stdout ---\n${firstLines(run.stdout)}\n--- stderr ---\n${firstLines(run.stderr)}`;
}

/** The first 40 lines of `text`, so a run of the whole suite does not flood the message. */
function firstLines(text: string): string {
  const all = text.split("\n");
  return all.length <= 40 ? text : `${all.slice(0, 40).join("\n")}\n... (${all.length - 40} more lines)`;
}

/** Whether `stdout` has a line reporting the test `name` with `mark` (✔ or ✖), as the spec reporter prints it. */
function reported(stdout: string, mark: "✔" | "✖", name: string): boolean {
  return stdout.split(/\r?\n/).some((line) => line.trimStart().startsWith(`${mark} ${name} (`));
}

function assertOnlyPlantedFiles(run: ChildRun): void {
  assert.ok(!run.stderr.includes(GUARD_MARK) && !run.stdout.includes(GUARD_MARK), `acceptance/run ran the repository's own acceptance files, not only the files it was given\n${show(run)}`);
}

test("AC99 acceptance/run starts every file it is given at once: availableParallelism() + 2 files of one 20-second test each pass in under 35 seconds", { timeout: 60_000 }, async () => {
  const dir = tempDir();
  const guard = plantGuard(dir);
  const count = availableParallelism() + 2;
  const names: string[] = [];
  const files: string[] = [];
  for (let n = 1; n <= count; n++) {
    const name = `waits 20 seconds ${n}`;
    names.push(name);
    files.push(plantTest(dir, `wait-${n}.test.mjs`, name, "() => new Promise((r) => setTimeout(r, 20_000))"));
  }

  const run = await acceptanceRun(files, guard);

  assert.ok(!run.killed, `acceptance/run did not finish within ${DEADLINE_MS / 1000} seconds\n${show(run)}`);
  assertOnlyPlantedFiles(run);
  assert.equal(run.code, 0, show(run));
  const missing = names.filter((name) => !reported(run.stdout, "✔", name));
  assert.deepEqual(missing, [], `these planted tests were not printed with ✔\n${show(run)}`);
  // Two rounds of files would take at least 40 seconds.
  assertTook(run, { atLeast: 20, under: 35 });
});

test("AC100 a failing test still fails acceptance/run and is named with ✖, beside a passing one named with ✔", { timeout: 60_000 }, async () => {
  const dir = tempDir();
  const guard = plantGuard(dir);
  const passing = plantTest(dir, "passing.test.mjs", "planted test that passes", "() => {}");
  const failing = plantTest(dir, "failing.test.mjs", "planted test that fails", '() => { throw new Error("fails on purpose"); }');

  const run = await acceptanceRun([passing, failing], guard);

  assert.ok(!run.killed, `acceptance/run did not finish within ${DEADLINE_MS / 1000} seconds\n${show(run)}`);
  assertOnlyPlantedFiles(run);
  assert.notEqual(run.code, 0, `acceptance/run should exit non-zero when a test fails\n${show(run)}`);
  assert.ok(reported(run.stdout, "✔", "planted test that passes"), `the passing test should be printed with ✔\n${show(run)}`);
  assert.ok(reported(run.stdout, "✖", "planted test that fails"), `the failing test should be printed with ✖\n${show(run)}`);
});
