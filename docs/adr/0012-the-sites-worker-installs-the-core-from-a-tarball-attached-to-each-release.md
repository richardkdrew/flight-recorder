# 0012: The site's Worker installs the core from a tarball attached to each release, and passes in its model, its spending ledger and a retro's progress

Status: draft
Date: 2026-12-12

## Context

Live questions run Flight Recorder's agent on the site's Cloudflare Worker, which lives in its own repository, `flight-recorder-site`, beside the published data set it must read (ADR 0008).
The core is a private workspace package used as source (ADR 0001), so nothing outside this repository can install it as it is.
The owner's `TYPESCRIPT.md` says a package installed elsewhere ships JavaScript built with `tsc`; `DEPLOY.md` says a release attaches its artefact to the tag's GitHub release, while `GITHUB.md` says not to build release automation until its lack causes friction. The owner has decided that nothing in a release is done by hand.
Flight Recorder is released with `orc release`, which tags each release `v<major>.<minor>.<patch>` and creates its GitHub release with the owner's GitHub login.
The core also names its model once, `claude-sonnet-5-5` (ADR 0003), has no spending cap, and returns a retro only when it ends, while the site needs `claude-haiku-5-5`, a daily cap checked before each model call, and a retro a visitor can watch step by step.

## Decision

- Live questions are two changes, one in each repository, in order: this one makes the core installable and gives it what the Worker needs; the site's change then builds the Worker, the page and the spending caps on it.
- The tarball is a release output. `make pack-core`, run on a release's commit, builds the core to JavaScript with `tsc` and packs it, with its three prompts, as `dist/core/flight-core-<version>.tgz`, the version being the release's tag without its `v`; it refuses a commit without exactly one such tag, or with any change git would report. The same commit always gives the same bytes.
- A workflow, `.github/workflows/release.yml`, attaches the tarball: on each published release it checks out the release's tag, runs `make setup` and `make pack-core`, and uploads the tarball to that release with `gh release upload --clobber`, using the workflow's own token with `contents: write` in that one job. Because orc creates releases with the owner's login, the release event starts it; a release created with a workflow token would not. The site installs it from the release's download URL, and npm's lockfile `integrity` checks it; the site does not commit it. A new core is a new release, and a change in the site's repository to take it.
- The core's workspace `package.json` has no version: the release's tag is the only one.
- The core takes three new, optional dependencies from the runtime: `modelId` (by default `claude-sonnet-5-5`), `spending` (asked before each model call, told each call's cost after it) and, for a retro, `onProgress`. The CLI passes only what it passes today, so its behaviour does not change.
- The price of each model the core can be capped for is a table in the core, beside the model's name, so a call's cost is worked out in one place.

## Alternatives

- **Put the Worker in this repository:** the published data set and the page are in the site's repository, so the site would still need a change, and the data set would be kept twice.
- **Move the site into this repository:** one change, but it merges two projects with their own checks, deploys and history; hard to undo for one feature.
- **Publish to the npm registry or GitHub Packages:** an account and a token for the owner, and a public package nobody else needs.
- **Commit the tarball in the site's repository:** a binary in the site's history for each core, and nothing ties it to the release it came from.
- **A version in the core's `package.json`:** a second version to keep in step with the release's tag.
- **The owner packs and uploads the tarball by hand after each release:** no automation, as `GITHUB.md` section 6 prefers, but a manual step in every release, which the owner ruled out.
- **Pack in `ci.yml` on a tag push:** the tag can arrive before its GitHub release exists, so there may be nothing to attach to yet; the release's own event has the release, and keeps `ci.yml` to the checks orc reads.
- **Copy the core's source into the site:** two copies that drift, and the site's checks would lint code it does not own.
- **A git dependency on this repository:** npm cannot install one workspace package out of a repository.
- **Check spending in the Worker's `fetch`, around the SDK:** it works without the core, but a refusal would reach the core as a failed call; in the core it is one typed failure, tested here with recorded replies, and the CLI could use it too.

## Consequences

- A change to the core reaches the site only when it is released, the workflow attaches its tarball and the site takes the new version; the site's tests run against the exact bytes it ships.
- The repository must stay public, or the site needs a token to download a release's tarball.
- Re-running the workflow, or re-uploading a tarball packed again from the same commit, is harmless, since its bytes, and so the site's lockfile integrity, are the same.
- If `orc release` ever creates releases with a workflow token instead of the owner's login, the workflow stops starting and releases have no tarball; GitHub's immutable releases, if turned on, would also stop the upload.
- The workflow is release automation but builds no changelog and bumps no version, so the project does not adopt Conventional Commits.
- The tarball holds built JavaScript, so the site's bundler and its Workers test runner need no TypeScript from `node_modules`.
- The core's default model stays `claude-sonnet-5-5`; ADR 0003 still holds for the CLI, and the site names its own model in its configuration.
- The core's price table must change when Anthropic's prices do; a capped call with a model not in it is refused before any request.

## What enforces it

The acceptance tests of `docs/specs/live-questions.md`: AC94 to AC96 for the tarball, AC98 for the release workflow, AC88 and AC89 for the model, AC90 to AC92 for spending, AC93 for a retro's progress.
The site's lockfile, whose integrity npm checks on every install.
