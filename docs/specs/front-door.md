---
title: The front door
status: approved
size: full
criteria:
  - id: AC27
    kind: new
    text: "`README.md` at the repository's root holds, each as written: `The factory built the thing that critiques the factory`, `make setup`, `make install`, `ANTHROPIC_API_KEY`, `flight seed`, `flight ask`, `flight retro`, `flight propose`, `flight propose --log /tmp/flight-demo.db`, `[y/N]`, `withheld`, `opens an issue only for the factory's owner`, `--log`, `data/synthetic/events.jsonl`, a link to `https://github.com/richardkdrew/flight-recorder/pulls`, a link to `docs/ARCHITECTURE.md` and a link to `LICENSE`; and no line of it 40 characters or longer appears, trimmed, as a line of `docs/ARCHITECTURE.md`."
  - id: AC28
    kind: new
    text: "`LICENSE` at the repository's root is the MIT License text as SPDX publishes it, with the copyright line `Copyright (c) 2026 Richard Drew`."
  - id: AC29
    kind: new
    text: "`.github/workflows/ci.yml` runs on `pull_request` and on `push` to `main` only, sets `permissions: contents: read` at its top level, and has exactly four jobs, named exactly `make check`, `acceptance/run`, `make build` and `acceptance/smoke`, none depending on another; each runs `make setup` and then the command its name gives (`make check`, `acceptance/run`, `make build`, `acceptance/smoke`) on the Node in `.node-version`, and every action it uses is pinned to a 40-character commit SHA."
  - id: AC30
    kind: new
    text: "`orc-project.toml` at the repository's root holds the line `checks = \"ci\"`."
  - id: AC31
    kind: new
    text: "With a folder `.worktrees/<name>/` at the repository's root holding its own `tsconfig.json` and a `.ts` file that uses `any` and is not formatted as Prettier would format it, `make check-lint` and `make check-format`, run at the root, each exit 0 and name no file under `.worktrees/`."
  - id: AC32
    kind: new
    text: "ADRs 0001, 0002, 0003, 0004 and 0007 in `docs/adr/` each have the line `Status: accepted`, and none has a line starting `Status: proposed`."
  - id: AC33
    kind: new
    text: "`docs/specs/flight-propose.md` holds neither `0005` nor `0006`, and its Assumptions hold `ADR 0007`."
  - id: AC34
    kind: existing
    text: "With a file in `apps/cli/src/` that reads `process.env` and is not formatted as Prettier would format it, `make check-lint` and `make check-format`, run at the root, each exit non-zero and name that file."
questions: []
---

# The front door

## What

An engineer opening the repository finds a README that says what Flight Recorder is, how to install it and try `flight ask`, `flight retro` and `flight propose` on the synthetic data set, who can do what with each, and where to see each change going through the factory, plus an MIT licence.
Every pull request and every push to `main` runs the four checks orc reads on GitHub Actions, so each pull request shows its checks passing, and `orc-project.toml` moves the project's checks from your Mac to CI (closes #4).
`make check` in the main checkout stops failing while a change is in progress in `.worktrees/`, the merged ADRs say `accepted`, and the flight-propose spec stops pointing at ADRs that were never merged.

## Approach

Files only, and no new dependency: no manifest or lock file changes (`package.json`, `package-lock.json`, `apps/cli/package.json` and `packages/core/package.json` stay as they are).
The workflow is CI configuration and `eslint.config.js` a lint setting, so each stops the run for your allowance; the request settles both.

**`README.md`** (AC27), short, written for someone who has never seen the factory, and drawn from `docs/ARCHITECTURE.md` in new words rather than copied:

1. `# Flight Recorder`, then what it is in two or three sentences: an agent that reads a software factory's event log, explains each delivery and proposes one improvement at a time; the line `The factory built the thing that critiques the factory.`; and that the factory is orc, where an owner agrees a spec and agents build, test and review it.
2. `## What it does`: `flight ask`, `flight retro` and `flight propose`, one line each; every claim cites event ids, and it only reads the log, its one write being an issue the owner confirms.
3. `## Who can do what`: `flight ask` and `flight retro` work for anyone on the synthetic data; `flight propose` drafts a proposal for anyone, but opens an issue only for the factory's owner, since opening one needs `gh` logged in with access to the factory's repository, which is private.
4. `## Install`: Node 26 (`.node-version`, read by fnm), `make setup`, then `make install` to put `flight` on the PATH, or `make build` for `dist/flight`, which runs on its own; `ANTHROPIC_API_KEY` in the environment, and that each question spends a little on the Anthropic API.
5. `## Try it without a factory`: the synthetic data set, `data/synthetic/events.jsonl`, shaped like the real log with made-up projects; `flight seed /tmp/flight-demo.db`, then `flight ask "Which delivery took longest?" --log /tmp/flight-demo.db`, `flight retro --log /tmp/flight-demo.db` and `flight propose --log /tmp/flight-demo.db`.
6. `## Proposing an improvement`, as fully as ask and retro: how to run `flight propose` (with `--log` and `--since <YYYY-MM-DD>`, as `flight retro` takes them); that it prints the retro and then one proposal, a title, the problem and the change, with the events it rests on, or `not enough data yet` when the retro finds no cause that repeats; that at a terminal it then asks `[y/N]` before opening the proposal, exactly as printed, as an issue on the factory's repository through `gh`, and that on any answer but `y` or `yes`, or with no terminal, it opens nothing; and that a proposal holding a change's or a project's name, a path or an email address is withheld, not printed, with the reason on stderr, and can be run again.
7. `## On a factory's own log`: with no `--log`, it reads `$XDG_STATE_HOME/orc/events.db` (by default `~/.local/state/orc/events.db`), read-only.
8. `## How it was built`: each change went through the factory, and its pull request holds the spec, the tests, the review findings and the owner's decisions; a link to `https://github.com/richardkdrew/flight-recorder/pulls?q=is%3Apr+is%3Amerged`, and to `docs/specs/`, `docs/ARCHITECTURE.md` and `docs/adr/`.
9. `## Development`: `make check` (never calls a live model) and `acceptance/run`, both also run on every pull request.
10. `## Licence`: MIT, with a link to `LICENSE`.

It neither names nor links to the factory's repository, which is private; it calls it "the factory's repository".
Prettier checks `README.md` (`docs/` is ignored, the README is not), so it is written as Prettier formats it.

**`LICENSE`** (AC28): the MIT License text, `Copyright (c) 2026 Richard Drew`.
`package.json` gains no `license` field: the packages are private and never published, and it would change a manifest.

**CI** (AC29, AC30; closes #4).
`orc-project.toml` at the root holds one line, `checks = "ci"`, so orc reads the checks from GitHub's check runs on the commit it pushed; the preview is still `make build` on your Mac.
`.github/workflows/ci.yml` is exactly this, as Prettier formats it:

```yaml
# The checks orc reads (orc-project.toml: checks = "ci"). Each job's name is the check orc looks for:
# rename one and every change fails its checks. It references no secret.
name: ci

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  check:
    name: make check
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version-file: .node-version
          cache: npm
      - run: make setup
      - run: make check
  acceptance:
    name: acceptance/run
    # the same steps, ending in: - run: acceptance/run
  build:
    name: make build
    # the same steps, ending in: - run: make build
  smoke:
    name: acceptance/smoke
    # the same steps, ending in: - run: acceptance/smoke
```

Each of the four jobs is written out in full with the steps of `check`; the comments in the sketch above are not in the file.
Why each choice:

- It runs on every pull request, so each one shows its checks, and on every push to `main`, so the merged commit has them too; orc reads them on both.
- Four jobs, one per check, because orc reads each check by its job's name; `make build` and `acceptance/smoke` are jobs of their own for the same reason, though nothing deploys, so nothing is uploaded.
- Each action is pinned to a full commit SHA, with its version in a comment, because a tag can later be moved to different code and a SHA cannot.
- `permissions: contents: read`: a job can read the repository and nothing more, so code in a pull request cannot write to the repository, its issues or its releases with the job's token.
- No secret: the checks never call a live model, and a workflow that holds no secret cannot leak one.
- `persist-credentials: false`, so the checkout's token is not left in `.git/config` for later steps to find.
- `ubuntu-24.04` rather than `ubuntu-latest`, so a new runner image cannot change the results unannounced; a 20-minute limit, so a test that hangs stops there rather than at GitHub's six-hour default.
- `node-version-file: .node-version`, the file fnm already reads on the Mac, so CI and the Mac run the same Node from one place; `cache: npm` keys on `package-lock.json`.

The jobs run side by side with no `needs`, so one failing never leaves another skipped, which orc would count as missing.
A push to `main` is never cancelled, so a merged commit always has its four results.
The Makefile already runs on the `node` on the PATH when fnm is absent, which on the runner is the Node 26 that `setup-node` installs, so nothing in the Makefile or the scripts changes.
`AGENTS.md`'s line "The project's checks run on the owner's Mac; there is no CI workflow." becomes: the checks run on GitHub Actions, the four job names are what orc reads, and `make check` and the acceptance tests are still run on the Mac while building.

**Worktrees** (AC31, AC34).
`eslint.config.js` adds `.worktrees/` to its `ignores`, and `.prettierignore` adds `.worktrees/`.
`.gitignore` adds `.worktrees/` too, so `git status` in the main checkout stays clean while a change is in progress and `git add -A` can never add a worktree as an embedded repository.
Vitest and `tsc` are already pointed at `packages/*`, `apps/*` and each package, so they need nothing.

**The ADRs** (AC32): 0001, 0002, 0003, 0004 and 0007 change `Status: proposed` to `Status: accepted`, their only change; each was merged with its change, so the decision it records is in force, which is what `accepted` says; an ADR stays `proposed` only until its change merges.

**The flight-propose spec** (AC33): line 144 becomes:
`- F1 changes the filter as an earlier revision decided it, and ADR 0007 records the filter as decided.`

**`docs/ARCHITECTURE.md`** now says where the checks run and that the repository is MIT-licensed, and I have updated it with this draft.

**The repository's description and topics** are settings on GitHub, not files, and the agents may not run `gh`, so you set them once, after the merge:

```sh
gh repo edit richardkdrew/flight-recorder \
  --description "An agent that reads a software factory's event log, explains each delivery and proposes one improvement at a time. Built by the factory it critiques." \
  --add-topic ai-agents,claude,anthropic,typescript,cli,sqlite,software-factory,retrospectives
```

**Test seams**:

- AC27, AC28, AC30, AC32, AC33: read the files at the repository's root, `README.md`, `LICENSE`, `orc-project.toml`, `docs/adr/000{1,2,3,4,7}-*.md` and `docs/specs/flight-propose.md`, as text.
- AC29: read `.github/workflows/ci.yml` as text in the shape above: the top-level `on:`, `permissions:` and `jobs:` blocks, each job's `name:` line at four spaces' indent, its `needs:` (absent), its `uses:` lines and its `run:` lines in order.
- AC31, AC34: `make check-lint` and `make check-format` run at the repository's root, with a planted folder `.worktrees/ac31-probe/` (AC31) or a planted file `apps/cli/src/ac34-probe.ts` (AC34), removed in `finally`.
  Both run in one test file, one after the other, since each plants a file the other's run would see; the whole-repo lint may take a minute, so the test sets its own limit of 180 seconds.

## Out of scope

- `.npmrc` (#3): you add it by hand.
- Setting the description and topics from the repository or a workflow.
- Branch protection or a ruleset requiring the four checks.
- A deploy workflow, artefact uploads, Dependabot, badges, and a `CONTRIBUTING.md`.
- Any change to the CLI, the core, the Makefile, `acceptance/run`, `acceptance/smoke` or `scripts/build-dist`.

## Assumptions

- The repository is `richardkdrew/flight-recorder`, from the main checkout's `origin`.
- The copyright holder is `Richard Drew`, the name on the commits, and the year 2026; change it in one line if you want your GitHub handle or another name.
- The description and topics above are mine to propose, and you run the command; override the wording freely.
- orc opens each change's pull request before it reads the checks, since a `pull_request` workflow does not run for a pushed branch with no pull request; GitHub attaches those check runs to the pushed head commit.
- The existing acceptance tests and the smoke check pass on Ubuntu as they do on the Mac: they use temporary homes, `node:sqlite` and Bash, and the smoke check's `make` error pattern matches GNU make's `[Makefile:51: dev]`; if one does not, the build will stop for you, since the tests are frozen.
- `actions/setup-node` is pinned to v7.1.0, `949feb2413d6458794dcd2491c4babbbce0c15c1`, the latest release, as you gave it; `actions/checkout` is pinned to v7.0.1, `3d3c42e5aac5ba805825da76410c181273ba90b1`, which I could not check here is still the latest.
- `setup-node` reads `.node-version` (`26`) and installs the newest Node 26, as fnm does on the Mac.
- The timing tests (AC5, AC19, AC23) wait in real time on the runner too, so `acceptance/run` takes a few minutes per pull request; Actions are free for a public repository, so this costs nothing.
- No ADR for moving the checks: it is undone by deleting two files; `docs/ARCHITECTURE.md` and the workflow's own comment record the job-name contract.
- On the synthetic data, `flight propose` drafts a proposal only when the retro finds a cause that repeats; the README says so, and that it otherwise says `not enough data yet`.
- AC27 checks the README by fixed strings, so the sentence on who can do what holds `opens an issue only for the factory's owner` word for word.
- AC32 names the five ADRs rather than every file in `docs/adr/`, so the next change's new, still-proposed ADR does not fail it.
- AC34 is the guard that the new ignores did not stop the checks seeing real source.

## Later

- A ruleset on `main` requiring the four checks, now that the repository is public and GitHub offers it free.
- Dependabot for GitHub Actions and npm, so the action pins and the packages stay current without anyone checking by hand.
- A homepage link in the repository's settings once the public site exists.
- A factory change so an ADR becomes `accepted` when its change merges, rather than by hand.
