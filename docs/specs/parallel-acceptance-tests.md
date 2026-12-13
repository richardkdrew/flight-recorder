---
title: Parallel acceptance tests
status: approved
size: small
criteria:
  - id: AC99
    kind: new
    text: "`acceptance/run` starts every test file it is given at the same time: given `os.availableParallelism() + 2` planted test files outside the repository, each holding one test that waits 20 seconds, `acceptance/run <file> ...` exits 0, prints each planted test's name with `✔`, and finishes in under 35 seconds (two rounds of files would take at least 40)."
  - id: AC100
    kind: existing
    text: "A failing test still fails the run and is named: given one planted file whose test passes and one whose test fails, `acceptance/run <passing file> <failing file>` exits non-zero, prints the passing test's name with `✔` and the failing test's name with `✖`."
questions: []
---

# Parallel acceptance tests

## What

`acceptance/run` starts all the acceptance test files at once, instead of the 3 at a time Node picks on CI's 4-CPU runner, so the five files that wait out a real limit (three of 120 seconds, two of 60) wait together rather than in turns.
The `acceptance/run` job on CI should then take under 3 minutes, down from about 4; that is read off the change's pull request, since no test can time the CI job.
No existing test changes.

## Approach

**Why it takes 4 minutes now.**
`node --test` runs `os.availableParallelism() - 1` files at a time, which is 3 on GitHub's 4-CPU `ubuntu-24.04` runner.
The five waiting files (`acceptance/ac5-default-timeout.test.ts`, `acceptance/ac13-default-timeout.test.ts`, `acceptance/ac19-default-timeout.test.ts`, `acceptance/ac23-gh-timeout.test.ts`, `acceptance/ac40-gh-timeout.test.ts`) need 480 seconds of slot time between them, so at least 160 seconds on 3 slots, and they are spread through the sorted file list, so the last one starts late.
Their waits are idle timers, not CPU, so running them beside everything else costs almost nothing.

**The change, in `acceptance/run` only.**

- `acceptance/run` takes optional test file paths; with none, it runs `acceptance/*.test.ts`, as now.
- It passes `--test-concurrency=<the number of files>` to `node --test`, so every file starts at once whatever its place in the order, and a new timing test added later also overlaps.
  Roughly: `[ "$#" -eq 0 ] && set -- "$here"/*.test.ts`, then `node --test --test-reporter=spec --test-concurrency="$#" --test-timeout=90000 "$@"`.
- Everything else stays: the pinned Node through fnm, the `npm ci` when packages are missing or stale, the spec reporter, the 90-second default per test, the exit code.
- The comment above the `exec` line says why the files all start at once.
- `AGENTS.md`'s line that the acceptance run "takes about two minutes" is corrected to say the waiting files overlap.
- `docs/ARCHITECTURE.md`: one line under "Tests and evals" (done in this spec).

The waits all start within the first seconds, so the run takes a little over 120 seconds; the other files' CPU work (under 4 minutes of slot time today, most of it the waits) fits beside them on 4 CPUs.
`.github/workflows/ci.yml`, the Makefile, the manifests and lock files do not change.

**Why this and not a fixed number.**
A fixed `--test-concurrency` such as 8 still leaves `ac5-default-timeout` (about the 50th file in sorted order) starting only after the files before it, and a file list given in another order does not help, since `node --test` sorts the files it is given.
One count equal to the number of files is the one setting that makes every wait overlap without naming the timing files in the script, where a new one would be forgotten.

**Standards.**
`TYPESCRIPT.md` section 9 says a test never sleeps to wait for an outcome. AC99's planted files wait on a timer because the time a run takes is what is measured; they live in a temporary folder, not in `acceptance/`.
No standard covers how many test files run at once; this is the lightest change that meets the request.

**Test seams.**

- `acceptance/run <file> ...`, run as a child process from the repository's root, with its exit code, stdout and its time by the clock.
- Planted test files written by the test into its own temporary folder (from `tempDir()` in `acceptance/support.ts`), as `.test.mjs` files using `node:test`, such as `test("waits 20 seconds <n>", () => new Promise((r) => setTimeout(r, 20_000)))`, and one whose test throws.
- The new acceptance tests go in new files, such as `acceptance/ac99-ac100-run-at-once.test.ts`; each needs a `timeout` option of about 60,000 ms.

## Out of scope

- Any existing acceptance test, its bounds or its timeouts, and the timeout code itself.
- Making the 120-second waits shorter (a fake timer in the core, the Later item of the robust-timing-tests spec).
- `.github/workflows/ci.yml`, `make check`'s unit tests, `acceptance/smoke`, and `README.md` (its text is pinned by AC74).

## Assumptions

- GitHub's `ubuntu-24.04` runner for a public repository has 4 CPUs and 16 GB, so `node --test` now runs 3 files at a time there; I could not check the job's timings, since I may not run programs.
- `node --test` sorts the files it is given, so reordering the arguments would not start the waiting files first; I recall this from Node's runner and could not verify it on Node 26.
- Starting about 100 Node processes at once fits in the runner's memory (roughly 60 to 80 MB each) and on the owner's Mac; if it does not, a cap such as 32 is a one-line override.
- More files now run beside `acceptance/ac31-ac34-lint-and-format.test.ts`, which plants `apps/cli/src/ac34-probe.ts` in the checkout for a minute or two. A pack test's `repoCopy()` may copy that probe into its temporary repository; it is outside `packages/core`, so the tarball is unchanged, but a copy that runs as the probe is removed could fail once. This was already possible with 3 at a time; I accept the small risk rather than change a test, which the request rules out.
- The heavier contention in the first seconds could slow AC31's lint runs (80 seconds each) and the pack tests (180 seconds); the total CPU work is the same as now, so I expect both to stay within their limits.
- The CI time of under 3 minutes is the goal, not a criterion: no acceptance test can time its own CI job, and timing the five real waits inside a test would add two minutes to the run. AC99 checks the mechanism instead.
- `acceptance/run` with no arguments running every `acceptance/*.test.ts` file is checked by the CI run itself, not by a test, since a test would have to run the whole suite inside the suite.
- `size: small`: it edits one script and adds one acceptance file, and changes no earlier acceptance file.

## Later

- A fake timer injected into the core and the CLI, so the timeout tests take milliseconds and the run is no longer bound by the 120-second waits.
- Moving AC31/AC34's probes out of the shared checkout into a copy, as the pack tests do, so no file can see another's planted files.
