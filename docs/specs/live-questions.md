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
    text: "`make pack-core` writes `dist/core/flight-core-<version>.tgz`, `<version>` being `packages/core/package.json`'s `version`, and prints `packed dist/core/flight-core-<version>.tgz sha256 <its SHA-256 in lowercase hex>` on stdout; the tarball holds exactly `package/package.json`, `package/LICENSE`, `package/prompts/ask.md`, `package/prompts/propose.md`, `package/prompts/retro.md` (each prompt byte for byte the repository's), and one `.js` and one `.d.ts` under `package/dist/` for each `.ts` file in `packages/core/src/`; two runs on the same commit give byte-identical tarballs."
  - id: AC95
    kind: new
    text: "The packed `package/package.json` has `name` `@flight/core`, `type` `module`, `private` true, `dependencies` exactly `{\"zod\": \"4.6.7\"}`, no `engines` and no `scripts`; every `.js` file under `package/dist/` imports only relative `.js` paths and `zod`; and with the tarball extracted as `node_modules/@flight/core` beside zod 4.6.7, plain Node's `import(\"@flight/core\")` gives the functions `ask`, `retro`, `propose`, `prepareAnswers` and `costUsd`, and `import.meta.resolve(\"@flight/core/prompts/ask.md\")` gives the packed `prompts/ask.md`."
  - id: AC96
    kind: existing
    text: "`ask()`, `retro()` and `propose()` given no `spending` and no `onProgress`, on the recorded cases in `apps/cli/tests/recordings/`, send the same requests, in the same order, and return the same results as before this change."
questions:
  - id: Q1
    question: "Running the agent on the site's Worker needs Cloudflare's Workers Paid plan, 5 US dollars a month: the free plan allows 10 ms of CPU and 50 outside requests per visitor request, and one question can make 10 model calls and around 30 data reads. Do you accept that cost? It is set up before the site's change, not this one."
    recommendation: "Yes: on the free plan a question would be cut off part-way unpredictably, and the plan also lifts AI Gateway's free log limit; the 5 dollars a day cap on model spending is separate and unchanged."
    answer: null
  - id: Q2
    question: "As a backstop behind the code's 5 dollars a day, should the site's Anthropic key sit in its own Anthropic workspace with a monthly spend limit, and at what amount?"
    recommendation: "Yes, at 160 US dollars a month: just above 31 days at 5 dollars, so it stops spending only if the code's cap fails, and it keeps the site's spending apart from the CLI's in the Console."
    answer: null
---

# Live questions, part 1: the core for the site's Worker

## What

Live questions are built as two changes, one in each repository.
This one, in Flight Recorder, makes the core something the site's Worker can install and run: you run `make pack-core`, which packs the core, built to JavaScript with its prompts, as one tarball and prints its digest, and the site's change commits that tarball as it commits the data set.
The core also gains the three things the Worker needs and the CLI does not: it runs on whichever model it is given (the site will give `claude-haiku-5-5`), it asks a spending ledger before every model call and tells it what each call cost, and a retro reports each step as it happens, so a visitor can watch it run.
The second change, in `flight-recorder-site`, builds the Worker, the page, Turnstile, AI Gateway, the 10-an-hour limit and the 5-dollar day on top of this; it is outlined under Later, and the setup you do by hand for it is under Owner setup.

## Approach

**Two changes, this one first** (ADR 0012).
The page, the data set and the Worker all belong in the site's repository, so the site needs a change whatever this one does; the lightest way to share the core is to ship it as one built file the site installs, the way the export and the prepared answers already travel.
Putting the Worker here would keep the data set in two places; merging the repositories is hard to undo; publishing to a registry needs an account; a release workflow is automation `GITHUB.md` asks to wait for.

**Packing** (AC94, AC95).
A new `scripts/pack-core` (bash, like `scripts/build-dist`) and a `make pack-core` target:

1. `tsc -p packages/core/tsconfig.pack.json --outDir <temporary folder>/dist`, where the new `packages/core/tsconfig.pack.json` extends the core's own and sets `noEmit: false`, `declaration: true` and `rewriteRelativeImportExtensions: true`, so `./ask.ts` becomes `./ask.js`; the core's own `tsconfig.json`, with `types: []`, is unchanged, so a Node import still fails `tsc` there.
2. It copies `packages/core/prompts/*.md` and the repository's `LICENSE`, and writes the tarball's `package.json` from the workspace one: `name`, `version`, `type`, `private`, `license`, `dependencies`, and `exports` `{".": {"types": "./dist/index.d.ts", "default": "./dist/index.js"}, "./prompts/*": "./prompts/*"}`.
   The prompts stay one level above `dist/` as they are above `src/`, so `ASK_PROMPT_URL` and the others still resolve, and a bundler can import a prompt as text through `@flight/core/prompts/ask.md`.
3. `npm pack --pack-destination dist/core` in that folder, which gives fixed file times, so the same commit gives the same bytes; then it prints the line AC94 gives, and removes the folder.

`packages/core/package.json` gains `"version": "1.0.0"`, which also changes the workspace's entry in `package-lock.json`; its `exports` stays `./src/index.ts`, so the CLI keeps using the core as source.
`dist/core/` is inside `dist/`, already ignored by git, eslint and Prettier; `make build` still removes `dist/` whole, so `make pack-core` is run on its own.
This follows `TYPESCRIPT.md`: a package installed elsewhere ships JavaScript built with `tsc`.
No new dependency: `tsc` and `npm` are already here.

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

`PRICES` holds `claude-haiku-5-5` only: input 0.10, five-minute cache write 0.125, cache read 0.01, output 0.50, and five times each when a request's input passes 100,000 tokens.
`ask()` steps its runner by hand instead of `for await`, so it can call `allow()` before each `next()`, which is what makes the runner send its next request; `retroWithData()` and the proposal's call ask before their one request each.
A refusal is one new failure kind, `budget_spent`, on `AskFailure`, `RetroFailure` and `ProposalFailure`; the CLI never passes `spending`, but its failure lines gain `stopped: today's spending cap is reached` so every kind has one.
The core checks before each call and so may run past the cap by the calls already in flight, a few cents at most; the ledger, the day and the 5-dollar cap are the site's.
This follows `AGENT-APPS.md` section 6: the cap is enforced by the app's own code before each call.

**A retro's progress** (AC93).
`RetroDeps` gains `onProgress?: (step: RetroProgress) => void`, called with `facts` once the code has built the change sections, `request` before each request, and, in `propose()`, `retro` with the checked retro before the proposal's request.
The facts are the same object the result carries, so a visitor sees the code's sections first and the model's causes after, as `AGENTS.md` asks.
A question gets no progress in this change.

`index.ts` exports `costUsd`, `PRICES` and the types `Spending` and `RetroProgress`.
`docs/ARCHITECTURE.md` and ADR 0012 are updated with this draft.

**Files the build changes that orc watches:** `packages/core/package.json`, `package-lock.json` and `packages/core/tsconfig.pack.json`; no CI or deploy configuration, and no earlier acceptance file.

**Test seams:**

- `ask(question, deps)`, `retro(deps)` and `propose(deps)` from `@flight/core`, with `deps.modelId`, `deps.spending` (a fake recording each `allow()` and `spend()` call in order), `deps.onProgress` (a fake recording each step), and `deps.model` the CLI's `anthropicRunner()` over the replay `fetch` of `apps/cli/tests/replay.ts`, keeping each request body.
- `costUsd(model, usage)` and `PRICES` from `@flight/core`.
- `runCli([...], deps)` from `apps/cli/src/cli.ts` for AC89, with the replay `fetch`.
- `make pack-core` run as a process from the repository's root, its stdout read, and the tarball listed and extracted with `tar`; AC95 extracts it into a temporary folder with a link to the repository's `node_modules/zod` and imports it from a child `node`.
- AC96 runs each recorded case of `apps/cli/tests/recordings/` through the core with none of the new deps, and compares its requests and results with those the existing tests expect.

## Owner setup

Nothing for this change.
For the site's change, before its first preview, after you answer Q1 and Q2:

**After this change merges**

1. In this repository, on `main`: `make setup && make pack-core`. Leave the tarball where the site's change can copy it, and give that change the digest it prints.

**Cloudflare** (dashboard at https://dash.cloudflare.com, the account the site deploys to)

2. If you accept Q1: Workers & Pages > Plans > Workers Paid > Purchase.
3. AI > AI Gateway > Create Gateway. Name: `flight-recorder-site`. Then in its Settings:
   - Cache responses: on, with a TTL of 1 day, so a repeated question costs nothing.
   - Logs: on.
   - Authenticated Gateway: on; Create authentication token; copy it (shown once).
4. Turnstile > Add widget. Name: `flight-recorder-site`. Hostnames: `richardkdrew.workers.dev`, which covers the production address and every preview's. Widget mode: Managed. Pre-clearance: No. Create; copy the Site Key and the Secret Key.

**Anthropic** (Console at https://console.anthropic.com)

5. If you accept Q2: Settings > Workspaces > Create workspace, named `flight-recorder-site`; open it > Limits > set the monthly spend limit you chose.
6. API keys > Create key, in the workspace `flight-recorder-site` (or the default one, without Q2), named `site-worker`; copy it (shown once).

**The Worker's secrets** (in the `flight-recorder-site` folder, once the Worker exists, which it does from the site's first deploy)

7. `npx --no-install wrangler login`, then each of these, pasting the value when asked:
   - `npx --no-install wrangler secret put ANTHROPIC_API_KEY --name flight-recorder-site` (step 6)
   - `npx --no-install wrangler secret put TURNSTILE_SECRET_KEY --name flight-recorder-site` (step 4)
   - `npx --no-install wrangler secret put AI_GATEWAY_TOKEN --name flight-recorder-site` (step 3)
8. Give the site's change, as answers, the Turnstile Site Key (step 4, public) and the gateway's name; your account ID is already the `CLOUDFLARE_ACCOUNT_ID` secret.

The Cloudflare API token from `scripts/bootstrap-cloudflare` needs nothing new if the site keeps its data in a Durable Object, as Later recommends; if its design chooses D1 instead, add Account > D1 > Edit to that token.

## Out of scope

- Anything in `flight-recorder-site`: the Worker, the page, Turnstile, AI Gateway, the rate limit, the ledger and the daily cap, which are the next change.
- Progress for a question's tool calls, and streaming the model's text.
- Cost on the CLI's record lines, and a spending cap for the CLI.
- Prices for any model but `claude-haiku-5-5`.
- A release workflow, a registry, or any change to CI.
- Any change to the prompts, the tools, the citation check or the prepared file.

## Assumptions

- `claude-haiku-5-5`'s prices come from third-party pages, not Anthropic's own price page, which I could not read; the builder checks them against https://platform.claude.com/docs/en/about-claude/pricing before writing `PRICES`, and a difference changes AC92's numbers only.
- A reply served from AI Gateway's cache is still counted at full price, since the core cannot tell; the cap errs on the side of spending less.
- A request that fails or is aborted has no usage in its reply, so nothing is spent for it; the SDK's two retries of a failed request are inside one `next()`, so they are not asked about separately.
- npm pack writes the same bytes for the same files; if it does not, the builder makes the tarball reproducible some other way, since the site checks it by digest.
- The tarball keeps `private: true`, so it can never be published to a registry by mistake, and drops `engines`, since a Worker has no Node version; the site's Node is 22 or 24.
- The version starts at `1.0.0` and goes up with each tarball the site takes.
- No earlier criterion is replaced: the CLI passes none of the new deps, and AC89 and AC96 guard that.
- Dashboard labels in Owner setup are from Cloudflare's and Anthropic's documentation as I know it, not checked against the live dashboards; in particular, that a Turnstile hostname covers its subdomains, and that Workers previews use the same Worker's secrets.
- The Workers Rate Limiting binding only counts over 10 or 60 seconds, so the site's 10-an-hour limit needs its own counter (in Later).

## Later

- **Live questions, part 2, in `flight-recorder-site`:** the next change, with its own spec, recommended as:
  - the tarball committed unchanged and installed with `file:`, checked by its digest;
  - the Worker gains routes for a question and a retro, which check Turnstile's token with `siteverify`, then the visitor's count (at most 10 questions or retros an hour, by a hash of their address) and the day's spending, then run `ask()` or `propose()` with `modelId` `claude-haiku-5-5` and the Anthropic SDK's tool runner pointed at AI Gateway;
  - the published events in a SQLite-backed Durable Object built from the bundled `data/events.jsonl` and named by its digest, rather than D1, so a preview's data set never overwrites production's and the deploy needs no database step; the ledger in a second Durable Object, one for every version, so previews and production share one 5-dollar day (UTC);
  - a retro streamed to the page as `onProgress` reports it; approving or rejecting its proposal kept only in the visitor's browser session, with nothing sent anywhere;
  - the page saying, once the day's 5 dollars are spent, that live answers are off until midnight UTC, and showing the prepared answers and retro as they are today;
  - its first page script and Turnstile's script, both of which the site's ADR 0004 rules out today, so that change supersedes it.
- Progress for a question's tool calls, so a visitor can watch a question too.
- A workflow that attaches the tarball to a GitHub release on a tag, if copying it by hand becomes friction.
- Cost on the CLI's record lines, using `costUsd` with a price for `claude-sonnet-5-5`.
