---
title: Live questions, part 1 - the core for the site's Worker
status: draft
size: full
criteria:
  - id: AC88
    kind: new
    text: "`ask()`, `retro()` and `propose()` from `@flight/core`, given `modelId: \"claude-haiku-5-5\"` in their deps, send every request with `model` `claude-haiku-5-5`, and every record they return (`record`, and a proposal's `record` and `drafted.model`) names `claude-haiku-5-5`; given no `modelId`, every request and record names `claude-sonnet-5-5`."
  - id: AC89
    kind: existing
    text: "`flight ask`, `flight retro`, `flight propose` and `flight prepare` still send every request with `model` `claude-sonnet-5-5` and print their `flight: model=claude-sonnet-5-5` record lines, and a file `flight prepare` writes still has `model` `claude-sonnet-5-5`."
  - id: AC90
    kind: new
    text: "Given `spending` whose `allow()` resolves `false`, `ask()` sends no request and returns the failure `budget_spent`, `retro()` sends no request and returns the failure `budget_spent` with its facts (`changes`, `leftOut`, `otherNotes`, `since`), and `propose()` sends no request and returns that retro failure with `proposal` null; `allow()` is called before each request and never after the last one."
  - id: AC91
    kind: new
    text: "When `allow()` resolves `true` for the first n requests and `false` after: `ask()` on replies that would call tools 5 times sends exactly n requests for each n from 1 to 4 and returns `budget_spent`; a `retro()` whose first reply is withheld sends 1 request and returns `budget_spent` instead of asking again; `propose()` with n = 1, after a retro that printed a cause, returns that retro's outcome unchanged and the proposal failure `budget_spent`, having sent 1 request."
  - id: AC92
    kind: new
    text: "With `spending` given and `modelId` `claude-haiku-5-5`, after each reply and before the next `allow()`, `spend(usd)` is called once with `costUsd(\"claude-haiku-5-5\", usage)` from `@flight/core`, which is (input_tokens x 0.10 + cache_creation_input_tokens x 0.125 + cache_read_input_tokens x 0.01 + output_tokens x 0.50) / 1,000,000 when the three input counts sum to 100,000 or fewer, and five times that otherwise: a reply with 1,000 input and 200 output tokens costs 0.0002; with `spending` given and a `modelId` that `costUsd` does not price, the call rejects with an error naming the model and sends no request."
  - id: AC93
    kind: new
    text: "`retro()` and `propose()` given `onProgress` call it, in this order: once with `{kind: \"facts\", facts}` before any request, where `facts` equals the result's `since`, `changes`, `leftOut` and `otherNotes`; with `{kind: \"request\", purpose: \"retro\"}` just before the retro's request and `{kind: \"request\", purpose: \"retro_retry\"}` just before its retry; for `propose()`, once with `{kind: \"retro\", result}`, equal to the returned retro result, then `{kind: \"request\", purpose: \"proposal\"}` just before the proposal's request. With fewer than 2 accepted changes only the `facts` call is made."
  - id: AC94
    kind: new
    text: "On a commit that has exactly one tag of the form `v<major>.<minor>.<patch>`, with no uncommitted or untracked change, `make pack-core` writes `dist/core/flight-core-<version>.tgz`, `<version>` being the tag without its `v` (tag `v0.7.0` gives `flight-core-0.7.0.tgz`), and prints `packed dist/core/flight-core-<version>.tgz` on stdout; the tarball holds exactly `package/package.json`, `package/LICENSE`, `package/prompts/ask.md`, `package/prompts/propose.md`, `package/prompts/retro.md` (each prompt byte for byte the commit's), and one `.js` and one `.d.ts` under `package/dist/` for each `.ts` file in `packages/core/src/`; two runs on the same commit give byte-identical tarballs."
  - id: AC95
    kind: new
    text: "The packed `package/package.json` has `name` `@flight/core`, `version` `<version>` from the tag, `type` `module`, `private` true, `dependencies` exactly `{\"zod\": \"4.6.7\"}`, no `engines` and no `scripts`; every `.js` file under `package/dist/` imports only relative `.js` paths and `zod`; and with the tarball extracted as `node_modules/@flight/core` beside zod 4.6.7, plain Node's `import(\"@flight/core\")` gives the functions `ask`, `retro`, `propose`, `prepareAnswers` and `costUsd`, and `import.meta.resolve(\"@flight/core/prompts/ask.md\")` gives the packed `prompts/ask.md`."
  - id: AC96
    kind: new
    text: "`make pack-core` on a commit with no tag of the form `v<major>.<minor>.<patch>`, on one with two such tags, or with an uncommitted or untracked change, exits non-zero, prints on stderr which of these stopped it, and creates no file under `dist/core/`."
  - id: AC97
    kind: existing
    text: "`ask()`, `retro()` and `propose()` given no `spending` and no `onProgress`, on the recorded cases in `apps/cli/tests/recordings/`, send the same requests, in the same order, and return the same results as before this change."
  - id: AC98
    kind: new
    text: "`.github/workflows/release.yml` runs on `release` with `types: [published]` only, sets `permissions: contents: read` at its top level, and has exactly one job, with `permissions: contents: write`, whose steps check out `refs/tags/${{ github.event.release.tag_name }}`, set up Node from `.node-version`, and then run exactly `make setup`, `make pack-core` and an upload step, in that order, with every action pinned to a 40-character commit SHA; the upload step alone has `GH_TOKEN`, and its `run:` command, run by bash with `TAG=v9.9.9` and `GITHUB_REPOSITORY=owner/repo` and a `gh` on the PATH that records its arguments, calls `gh` once, with exactly `release upload v9.9.9 dist/core/flight-core-9.9.9.tgz --clobber --repo owner/repo`."
questions:
  - id: Q1
    question: "Running the agent on the site's Worker needs Cloudflare's Workers Paid plan, 5 US dollars a month: the free plan allows 10 ms of CPU and 50 outside requests per visitor request, and one question can make 10 model calls and around 30 data reads. Do you accept that cost? It is set up before the site's change, not this one."
    recommendation: "Yes: on the free plan a question would be cut off part-way unpredictably, and the plan also lifts AI Gateway's free log limit; the 1 dollar a day cap on model spending is separate and unchanged."
    answer: "Yes, I accept the Workers Paid plan at 5 US dollars a month."
  - id: Q2
    question: "As a backstop behind the code's 1 dollar a day, should the site's Anthropic key sit in its own Anthropic workspace with a monthly spend limit, and at what amount?"
    recommendation: "Yes, at 35 US dollars a month: just above 31 days at 1 dollar, so it stops spending only if the code's cap fails, and it keeps the site's spending apart from the CLI's in the Console."
    answer: "Yes, in its own Anthropic workspace, named flight-recorder-site, with a monthly spend limit of 35 US dollars."
  - id: Q3
    question: "Your request caps a day at 5 US dollars, but the earlier draft said 1, and Q2's 35 dollars a month was recommended as just above 31 days at 1 dollar. The spec now uses 5 a day. At 5 a day, 35 a month can run out in 7 busy days, and then live answers stop until the month resets (the site would show the prepared answers, as on a spent day). Keep the monthly limit at 35, or raise it?"
    recommendation: "Raise it to 160 US dollars, just above 31 days at 5, so it stays a backstop that stops spending only if the code's cap fails; keep 35 only if you want the month, not the day, to be the real limit."
    answer: null
---

# Live questions, part 1: the core for the site's Worker

## What

Live questions are built as two changes, one in each repository.
This one, in Flight Recorder, makes the core something the site's Worker can install and run: when orc publishes a release, a workflow in this repository checks out the release's tag, runs `make setup` and `make pack-core`, which packs the core, built to JavaScript with its prompts, as one tarball named after the release, such as `flight-core-0.7.0.tgz`, and attaches it to that GitHub release, with nothing done by hand.
The core also gains the three things the Worker needs and the CLI does not: it runs on whichever model it is given (the site will give `claude-haiku-5-5`), it asks a spending ledger before every model call and tells it what each call cost, and a retro reports each step as it happens, so a visitor can watch it run.
The second change, in `flight-recorder-site`, installs the tarball from the release and builds the Worker, the page, Turnstile, AI Gateway, the 10-an-hour limit and the 5-dollar day on top of this; it is outlined under Later, and the setup you do by hand is under Owner setup.

## Approach

**Two changes, this one first** (ADR 0012).
The page, the data set and the Worker all belong in the site's repository, so the site needs a change whatever this one does; the lightest way to share the core is one built file per release, which the site installs from the release's download URL and npm's lockfile checks.
Putting the Worker here would keep the data set in two places; merging the repositories is hard to undo; publishing to a registry needs an account.

**Packing** (AC94, AC95, AC96).
A new `scripts/pack-core` (bash, like `scripts/build-dist`) and a `make pack-core` target, which depends on the installed packages like the other targets:

1. It reads the version from the commit's tag: exactly one tag pointing at `HEAD` must match `v<major>.<minor>.<patch>` (orc's release tags, such as `v0.6.0`), and `git status --porcelain` must print nothing; otherwise it says which on stderr and exits 1 before writing anything.
2. `tsc -p packages/core/tsconfig.pack.json --outDir <temporary folder>/dist`, where the new `packages/core/tsconfig.pack.json` extends the core's own and sets `noEmit: false`, `declaration: true` and `rewriteRelativeImportExtensions: true`, so `./ask.ts` becomes `./ask.js`; the core's own `tsconfig.json`, with `types: []`, is unchanged, so a Node import still fails `tsc` there.
3. It copies `packages/core/prompts/*.md` and the repository's `LICENSE`, and writes the tarball's `package.json` from the workspace one, with the tag's version: `name`, `version`, `type`, `private`, `license`, `dependencies`, and `exports` `{".": {"types": "./dist/index.d.ts", "default": "./dist/index.js"}, "./prompts/*": "./prompts/*"}`.
   The prompts stay one level above `dist/` as they are above `src/`, so `ASK_PROMPT_URL` and the others still resolve, and a bundler can import a prompt as text through `@flight/core/prompts/ask.md`.
4. `npm pack --pack-destination dist/core` in that folder, which gives fixed file times, so the same commit gives the same bytes and a tarball packed again matches the one on the release; then it prints the line AC94 gives, and removes the folder.

`packages/core/package.json` is unchanged: the version lives only in the release's tag and the tarball, so there is no second version to keep in step, and the CLI keeps using the core as source.
`dist/core/` is inside `dist/`, already ignored by git, eslint and Prettier; `make build` still removes `dist/` whole, so `make pack-core` is run on its own.
This follows `TYPESCRIPT.md`: a package installed elsewhere ships JavaScript built with `tsc`.
No new dependency: `tsc`, `npm` and `git` are already here.

**Attaching it to the release** (AC98).
A new `.github/workflows/release.yml`, exactly this, as Prettier formats it (the two actions pinned to the same commits as `ci.yml`):

```yaml
# Attaches the core's tarball to each release (ADR 0012). orc creates releases with the owner's login, so its
# published event starts this workflow; a release created with a workflow's GITHUB_TOKEN would not.
name: release

on:
  release:
    types: [published]

permissions:
  contents: read

jobs:
  attach-core:
    name: attach the core
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: refs/tags/${{ github.event.release.tag_name }}
          persist-credentials: false
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version-file: .node-version
          cache: npm
      - run: make setup
      - run: make pack-core
      - run: gh release upload "$TAG" "dist/core/flight-core-${TAG#v}.tgz" --clobber --repo "$GITHUB_REPOSITORY"
        env:
          GH_TOKEN: ${{ github.token }}
          TAG: ${{ github.event.release.tag_name }}
```

- Checking out the tag fetches that one tag, so `make pack-core` finds exactly one release tag on `HEAD`, and `node_modules/` from `make setup` is ignored, so the tree is clean; a release whose tag is not `v<major>.<minor>.<patch>` fails the job, with `make pack-core`'s reason in its log, and attaches nothing.
- The tag reaches the shell only through `env`, never written into the script, so a tag's text cannot run as a command.
- `--clobber` makes a re-run of the job harmless: it attaches the same bytes again.
- The write token is given only to this job, and `GH_TOKEN` only to its last step; `make setup` installs with `--ignore-scripts` and the packed `package.json` has no scripts, so no package's code runs beside the token.
- The job's name is not one of the checks orc reads (`checks = "ci"`), and it never runs on a pull request, so it changes no change's checks; AC29, which reads only `ci.yml`, is unchanged.

This follows `DEPLOY.md` section 3 (a release attaches its artefact to the tag's GitHub release) and `GITHUB.md` section 7 (actions pinned, least privilege, the token only where it is needed).
It departs from `GITHUB.md` section 6, which says to wait for release automation, on the owner's direction that nothing in a release is done by hand.

**The model** (AC88, AC89).
`AskDeps` and `RetroDeps` (and so `ProposeDeps`) gain `modelId?: string`, used in every request and record in place of `MODEL`; `MODEL` stays `claude-sonnet-5-5`, named once, as the default (ADR 0003). The CLI passes none.

**Spending** (AC90, AC91, AC92).
A new `packages/core/src/spending.ts`:

```ts
export interface Spending {
  /** Resolves false once today's budget is spent; asked before each request. */
  allow(): Promise<boolean>;
  /** Told each reply's cost in US dollars, once, before the next allow(). */
  spend(usd: number): Promise<void>;
}
export const PRICES; // per model, US dollars per million tokens
export function costUsd(model: string, usage: Usage): number;
```

`PRICES` holds `claude-haiku-5-5` only, at Anthropic's published prices: input 0.10, five-minute cache write 0.125, cache read 0.01, output 0.50, and five times each when a request's input passes 100,000 tokens.
`ask()` steps its runner by hand instead of `for await`, so it can call `allow()` before each `next()`, which is what makes the runner send its next request; `retroWithData()` and the proposal's call ask before their one request each.
A refusal is one new failure kind, `budget_spent`, on `AskFailure`, `RetroFailure` and `ProposalFailure`; the CLI never passes `spending`, but its failure lines gain `stopped: today's spending cap is reached` so every kind has one.
A run refused part-way returns the failure, never a partial answer, so the site can say the answer stopped and why.
The core checks before each call and so may run past the cap by the calls already in flight, a few cents at most; the ledger, the day and the 5-dollar cap are the site's.
This follows `AGENT-APPS.md` section 6: the cap is enforced by the app's own code before each call.

**A retro's progress** (AC93).
`RetroDeps` gains `onProgress?: (step: RetroProgress) => void`, called with `facts` once the code has built the change sections, `request` before each request, and, in `propose()`, `retro` with the checked retro before the proposal's request.
The facts are the same object the result carries, so a visitor sees the code's sections first and the model's causes after, as `AGENTS.md` asks.
A question gets no progress in this change.

`index.ts` exports `costUsd`, `PRICES` and the types `Spending` and `RetroProgress`.
`docs/ARCHITECTURE.md` and ADR 0012 are updated with this draft.

**Files the build changes that orc watches:** `packages/core/tsconfig.pack.json` and `.github/workflows/release.yml`; no dependency manifest or lock file, no change to `.github/workflows/ci.yml`, and no earlier acceptance file.

**Test seams:**

- `ask(question, deps)`, `retro(deps)` and `propose(deps)` from `@flight/core`, with `deps.modelId`, `deps.spending` (a fake recording each `allow()` and `spend()` call in order), `deps.onProgress` (a fake recording each step), and `deps.model` the CLI's `anthropicRunner()` over the replay `fetch` of `apps/cli/tests/replay.ts`, keeping each request body.
- `costUsd(model, usage)` and `PRICES` from `@flight/core`.
- `runCli([...], deps)` from `apps/cli/src/cli.ts` for AC89, with the replay `fetch`.
- `make pack-core` run as a process in a temporary git repository the test makes: a copy of the repository's files without `.git`, `node_modules` or `dist`, committed and tagged by the test (such as `v9.9.9`, and a second tag or an edit for AC96), with a link to the repository's `node_modules` listed in that repository's `.git/info/exclude`, since `.gitignore`'s `node_modules/` does not match a link; its stdout, stderr and exit code are read, and the tarball listed and extracted with `tar`.
  AC95 extracts it into another temporary folder with a link to the repository's `node_modules/zod` and imports it from a child `node`.
- AC98 reads `.github/workflows/release.yml` as text, in the shape above, as AC29 reads `ci.yml` (copying its small YAML reader rather than changing AC29's file); it takes the upload step's `run:` and runs it with `bash -c` in a temporary folder, with `TAG`, `GITHUB_REPOSITORY` and `GH_TOKEN` set and a fake `gh` first on the PATH that writes its arguments to a file.
- AC97 runs each recorded case of `apps/cli/tests/recordings/` through the core with none of the new deps, and compares its requests and results with those the existing tests expect.

## Owner setup

Nothing for this change, before or after it merges, and nothing after a release: `orc release` publishes the release and the release workflow attaches the tarball, a few minutes later, at `https://github.com/richardkdrew/flight-recorder/releases/download/v<version>/flight-core-<version>.tgz`.
Q1 and Q2 are answered, and Q3 only sets the amount in step 4; the steps below are for the site's change, before its first preview.

**Cloudflare** (dashboard at https://dash.cloudflare.com, the account the site deploys to)

1. Workers & Pages > Plans > Workers Paid > Purchase (5 US dollars a month, Q1).
2. AI > AI Gateway > Create Gateway. Name: `flight-recorder-site`. Then in its Settings:
   - Cache responses: on, with a TTL of 1 day, so a repeated question costs nothing.
   - Logs: on.
   - Authenticated Gateway: on; Create authentication token; copy it (shown once).
3. Turnstile > Add widget. Name: `flight-recorder-site`. Hostnames: `richardkdrew.workers.dev`, which covers the production address and every preview's. Widget mode: Managed. Pre-clearance: No. Create; copy the Site Key and the Secret Key.

**Anthropic** (Console at https://platform.claude.com)

4. Settings > Workspaces > Create workspace, named `flight-recorder-site`; open it > Limits > set the monthly spend limit to 35 US dollars (Q2), or the amount Q3 gives.
5. API keys > Create key, in the workspace `flight-recorder-site`, named `site-worker`; copy it (shown once).

**The Worker's secrets** (in the `flight-recorder-site` folder, once the Worker exists, which it does from the site's first deploy)

6. `npx --no-install wrangler login`, then each of these, pasting the value when asked:
   - `npx --no-install wrangler secret put ANTHROPIC_API_KEY --name flight-recorder-site` (step 5)
   - `npx --no-install wrangler secret put TURNSTILE_SECRET_KEY --name flight-recorder-site` (step 3)
   - `npx --no-install wrangler secret put AI_GATEWAY_TOKEN --name flight-recorder-site` (step 2)
7. Give the site's change, as answers, the Turnstile Site Key (step 3, public), the gateway's name, and the release whose tarball it installs; your account ID is already the `CLOUDFLARE_ACCOUNT_ID` secret.

The Cloudflare API token from `scripts/bootstrap-cloudflare` needs nothing new if the site keeps its data in a Durable Object, as Later recommends; if its design chooses D1 instead, add Account > D1 > Edit to that token.

## Out of scope

- Anything in `flight-recorder-site`: the Worker, the page, Turnstile, AI Gateway, the rate limit, the ledger, the daily cap and the concept page, which are the next change.
- Progress for a question's tool calls, and streaming the model's text.
- Cost on the CLI's record lines, and a spending cap for the CLI.
- Prices for any model but `claude-haiku-5-5`.
- A registry, any change to `.github/workflows/ci.yml`, and packing the core anywhere but on a published release.
- Any change to the prompts, the tools, the citation check or the prepared file.

## Assumptions

- orc's release tags have the form `v<major>.<minor>.<patch>`, as `v0.1.0` to `v0.6.0` in this repository do.
- `orc release` creates the GitHub release with the owner's login (the owner's word), so GitHub sends `release: published` to the workflow; a release created as a draft starts it when it is published. The first release after this change merges is the first to get a tarball; earlier releases have no `make pack-core` and get none.
- The repository does not have GitHub's immutable releases turned on (off by default); with it on, no asset can be attached after a release is published, and the workflow's upload would fail.
- `gh` is installed on GitHub's `ubuntu-24.04` runners, as their published image lists, so the workflow needs no action to install it.
- `actions/checkout` given a tag's ref fetches that tag, so `git tag --points-at HEAD` sees it at the default depth of 1; if it does not, the builder adds `fetch-tags: true` rather than changing `make pack-core`.
- The workflow is release automation, but it builds no changelog and bumps no version, so nothing consumes commit types and `GITHUB.md` section 3's Conventional Commits are not adopted.
- A failed run leaves the release without its tarball until the job is re-run from the run's page on GitHub; that is a recovery, not a release step, and `--clobber` makes it safe.
- The repository is public, so the site's CI and the Worker's build can download a release's tarball without a token; the site already links its pull requests.
- A reply served from AI Gateway's cache is still counted at full price, since the core sees no headers; the cap errs on the side of spending less, and the ledger's figures are what the replies would have cost uncached (see Later).
- A request that fails or is aborted has no usage in its reply, so nothing is spent for it; the SDK's two retries of a failed request are inside one `next()`, so they are not asked about separately.
- npm pack writes the same bytes for the same files; if it does not, the builder makes the tarball reproducible some other way, since a tarball packed again must match the lockfile's integrity.
- The tarball keeps `private: true`, so it can never be published to a registry by mistake, and drops `engines`, since a Worker has no Node version; the site's Node is 22 or 24.
- No earlier criterion is replaced: the CLI passes none of the new deps, and AC89 and AC97 guard that.
- The daily cap is 5 US dollars, as the request says; the earlier draft's 1 dollar was a mistake, corrected here and in `docs/ARCHITECTURE.md`. No criterion of this change names the amount, since the cap is the site's; Q1 and Q2 keep the wording they were answered in.
- Dashboard labels in Owner setup are from Cloudflare's and Anthropic's documentation as I know it, not checked against the live dashboards; in particular, that a Turnstile hostname covers its subdomains, and that Workers previews use the same Worker's secrets.
- The Workers Rate Limiting binding only counts over 10 or 60 seconds, so the site's 10-an-hour limit needs its own counter (in Later).

## Later

- **Live questions, part 2, in `flight-recorder-site`:** the next change, with its own spec, recommended as:
  - `@flight/core` installed from the release's download URL, `https://github.com/richardkdrew/flight-recorder/releases/download/v<version>/flight-core-<version>.tgz`, with npm's lockfile `integrity` checking it, instead of committing the tarball;
  - the Worker gains routes for a question and a retro, which check Turnstile's token with `siteverify`, then the visitor's count (at most 10 questions or retros an hour, by a hash of their address) and the day's spending, then run `ask()` or `propose()` with `modelId` `claude-haiku-5-5` and the Anthropic SDK's tool runner pointed at AI Gateway;
  - the published events in a SQLite-backed Durable Object built from the bundled `data/events.jsonl` and named by its digest, rather than D1, so a preview's data set never overwrites production's and the deploy needs no database step; the ledger in a second Durable Object, one for every version, so previews and production share one 5-dollar day (UTC), keeping each run's cost so the concept page can measure from it;
  - a retro streamed to the page as `onProgress` reports it; approving or rejecting its proposal kept only in the visitor's browser session, with nothing sent anywhere;
  - the prepared answers and retro shown as they are today whenever live answers are off;
  - its first page script and Turnstile's script, both of which the site's ADR 0004 rules out today, so that change supersedes it.
- **The site's page, in that change:**
  - before a visitor types, it shows how many of their 10 questions are left this hour, or that live questions are off for today;
  - when the day's 5 dollars are spent, it says live questions are back at the reset time in the visitor's own time zone, that the prepared answers still work, and that the site spends at most 5 dollars a day on live answers;
  - when a visitor's 10 are used, it says when they can ask again;
  - if the budget runs out during an answer, it says the answer stopped for that reason, and never shows part of an answer as complete;
  - if the Turnstile check fails, it asks them to reload and try again.
- **A short concept page on how live questions are paid for:** which model answers; how the spending is capped (Turnstile, 10 an hour per visitor, AI Gateway's cache, the 5-dollar day, and the workspace's monthly limit (Q3)); and why the prepared answers cost nothing.
  Its numbers, such as what was spent today and the average cost of a question so far, are measured from the spending ledger, never estimates.
- Counting a reply AI Gateway served from its cache as free (from its `cf-aig-cache-status` header), so the ledger and the concept page match what Anthropic bills.
- Progress for a question's tool calls, so a visitor can watch a question too.
- Cost on the CLI's record lines, using `costUsd` with a price for `claude-sonnet-5-5`.
