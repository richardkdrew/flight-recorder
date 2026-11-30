// AC31: with a folder `.worktrees/<name>/` at the repository's root holding its own `tsconfig.json` and a `.ts`
// file that uses `any` and is not formatted as Prettier would format it, `make check-lint` and `make check-format`,
// run at the root, each exit 0 and name no file under `.worktrees/`.
// AC34 (existing): with a file in `apps/cli/src/` that reads `process.env` and is not formatted as Prettier would
// format it, `make check-lint` and `make check-format`, run at the root, each exit non-zero and name that file.
//
// Both are in this one file and run one after the other, since each plants a file the other's run would see.
// Each planted file is removed in `finally`. The whole-repository lint may take a minute, so each test has 180 seconds.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT, make, showMake } from "./front-door-support.ts";

const LIMIT = 180_000;
const EACH_RUN = 80_000;

// Uses `any` (which the lint forbids) and is not as Prettier would write it.
const PROBE_SOURCE = "export function probe( value:any ){return value}\nexport const   seen=probe( 1 )\n";

test("AC31 with a planted .worktrees/<name>/ folder, make check-lint and make check-format exit 0 and name no file under .worktrees/", { timeout: LIMIT }, async () => {
  const worktrees = join(ROOT, ".worktrees");
  const madeWorktrees = !existsSync(worktrees);
  const probe = join(worktrees, "ac31-probe");
  if (existsSync(probe)) throw new Error(`${probe} already exists; remove it and run again`);
  try {
    mkdirSync(join(probe, "src"), { recursive: true });
    writeFileSync(
      join(probe, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { strict: true, module: "nodenext", moduleResolution: "nodenext", target: "esnext", noEmit: true, types: [] },
        include: ["src"],
      }) + "\n",
    );
    writeFileSync(join(probe, "src", "probe.ts"), PROBE_SOURCE);

    for (const target of ["check-lint", "check-format"]) {
      const run = await make(target, EACH_RUN);
      assert.ok(!run.timedOut, showMake(target, run));
      assert.ok(!run.output.includes(".worktrees/ac31-probe"), `make ${target} named a file under .worktrees/\n${showMake(target, run)}`);
      assert.equal(run.code, 0, `make ${target} should exit 0 with a folder in .worktrees/\n${showMake(target, run)}`);
    }
  } finally {
    rmSync(madeWorktrees ? worktrees : probe, { recursive: true, force: true });
  }
});

test("AC34 with a planted file in apps/cli/src/ that reads process.env, make check-lint and make check-format exit non-zero and name that file", { timeout: LIMIT }, async () => {
  const file = join(ROOT, "apps/cli/src/ac34-probe.ts");
  if (existsSync(file)) throw new Error(`${file} already exists; remove it and run again`);
  try {
    writeFileSync(file, 'export const   home=process.env[ "HOME" ]\n');

    for (const target of ["check-lint", "check-format"]) {
      const run = await make(target, EACH_RUN);
      assert.ok(!run.timedOut, showMake(target, run));
      assert.notEqual(run.code, 0, `make ${target} should fail on apps/cli/src/ac34-probe.ts\n${showMake(target, run)}`);
      assert.ok(run.output.includes("apps/cli/src/ac34-probe.ts"), `make ${target} did not name apps/cli/src/ac34-probe.ts\n${showMake(target, run)}`);
    }
  } finally {
    rmSync(file, { force: true });
  }
});
