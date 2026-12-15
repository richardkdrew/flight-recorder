---
title: CLI sign-in
status: approved
size: small
criteria:
  - id: AC105
    kind: new
    text: "With `ANTHROPIC_API_KEY` unset and an `ant auth login` sign-in in the SDK's config folder (`$ANTHROPIC_CONFIG_DIR`, as the Approach's test seams set it up), `flight ask`, `flight retro`, `flight propose` and `flight prepare` each send every model request with the header `Authorization: Bearer <the sign-in's access token>`, and, given the same replies, end with the same exit code and stdout as the same run with `ANTHROPIC_API_KEY` set; with `ANTHROPIC_API_KEY` set as well as the sign-in, no request carries the sign-in's access token in any header and every request carries the key."
  - id: AC106
    kind: new
    text: "With `ANTHROPIC_API_KEY` unset and no sign-in (an empty `$ANTHROPIC_CONFIG_DIR`), `flight ask`, `flight retro` and `flight propose` on a log that opens, and `flight prepare` on a good data set, each send no request, exit 1, print nothing on stdout and print the stderr line `flight: ANTHROPIC_API_KEY is not set and there is no Anthropic CLI sign-in; set ANTHROPIC_API_KEY or run ant auth login`; `flight prepare` also leaves a file already at <file> with its bytes, and creates none. This replaces AC55's `ANTHROPIC_API_KEY` unset case (`flight: ANTHROPIC_API_KEY is not set`); the rest of AC55 is unchanged."
  - id: AC107
    kind: new
    text: "`README.md`'s `## Install` section holds `ant auth login` and `ANTHROPIC_API_KEY`, and its first `ant auth login` comes before its first `ANTHROPIC_API_KEY`."
questions: []
---

# CLI sign-in

## What

`flight ask`, `flight retro`, `flight propose` and `flight prepare` work for someone who has signed in with the Anthropic CLI (`ant auth login`), with no `ANTHROPIC_API_KEY` to set.
A key that is set still wins. When there is neither, the message says how to get one or the other.
The README's Install section describes both ways, sign-in first.

## Approach

**The SDK version.** The pinned `@anthropic-ai/sdk` 1.12.0 already supports the sign-in, so no package or lock file changes.
With no credential option given, its client resolves a default chain that reads `<config dir>/configs/<profile>.json` (`authentication.type` `user_oauth`) and `<config dir>/credentials/<profile>.json` (`access_token`, refreshed with its `refresh_token` when it expires). The config dir is `$ANTHROPIC_CONFIG_DIR`, else `$XDG_CONFIG_HOME/anthropic`, else `~/.config/anthropic`; the profile is `$ANTHROPIC_PROFILE`, else `<config dir>/active_config`, else `default`.
It sends the token as `Authorization: Bearer <token>` with `anthropic-beta: oauth-2025-04-20`.
That is where `ant auth login` writes, by Anthropic's CLI docs (`credentials/<profile>.json`, and `configs/<profile>.json` on a profile's first login).
`@anthropic-ai/sdk/core/credentials`, a public export of the package, has `loadCredentials()`, which returns the active profile's credentials file, or `null` when there is none.

**The change, all in `apps/cli`:**

- `apps/cli/src/model.ts`: `anthropicRunner(apiKey: string | undefined, fetch)`.
  - With a key, it builds the client exactly as today (`apiKey`, `baseURL`, `fetch`, `maxRetries`, `logLevel`), so the SDK reads no sign-in and every run with a key is unchanged.
  - With no key, it passes `apiKey: null` and `authToken: null` (the SDK's way to leave `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` in `process.env` unread, so `config.ts` stays the one reader of the key), and the same other options. The SDK then finds the sign-in itself.
  - `baseURL` stays pinned to `https://api.anthropic.com`, so a profile's own `base_url` is not followed.
  - A new `hasSignIn(): Promise<Result<boolean, string>>` in the same file calls `loadCredentials()`: `true` when it returns credentials, `false` for `null`, and the error's message when it throws (for example, `ANTHROPIC_PROFILE` naming a profile that does not exist).
- `apps/cli/src/cli.ts`: the four places that print `flight: ANTHROPIC_API_KEY is not set` today (`askCommand`, `retroCommand`, `proposeCommand`, `prepareCommand`), at the same point in each, now do this when `config.apiKey` is undefined:
  - no sign-in: print AC106's line and exit 1;
  - `hasSignIn()` failed: print `flight: could not read the Anthropic CLI sign-in: <message, on one line>` and exit 1;
  - otherwise, go on with `anthropicRunner(undefined, deps.fetch)`.
  `runRetro` takes `string | undefined` for the key.
  A sign-in whose token has expired and cannot be refreshed fails at the first request and ends as any failed model call does today, with the SDK's message.
- `config.ts` is unchanged: `ANTHROPIC_API_KEY` is still read there only, and an empty one still counts as unset.
- Unit tests: `apps/cli/tests/cli.test.ts` and `apps/cli/tests/retro.test.ts` change their "missing ANTHROPIC_API_KEY" cases to the new line. Every unit test that runs with no key points `ANTHROPIC_CONFIG_DIR` at an empty temporary folder (`vi.stubEnv`), so the owner's own sign-in never reaches a test.
- `README.md`, `## Install`: replace the line about `ANTHROPIC_API_KEY` with the two ways, sign-in first. Something like:
  "`flight ask`, `flight retro` and `flight propose` call Claude through the Anthropic API, and need one of these:
  - the Anthropic CLI's sign-in: install [`ant`](https://platform.claude.com/docs/en/api/sdks/cli) and run `ant auth login` once; Flight Recorder finds it on its own;
  - an API key in `ANTHROPIC_API_KEY`. A key that is set is used even when you have signed in."
  Keep the spending sentence after it. No line of 40 characters or more may copy a line of `docs/ARCHITECTURE.md` (AC27).
- `docs/ARCHITECTURE.md` gains one line on how the CLI finds its credentials, and one under "Read-only" on the SDK refreshing the sign-in's own file.

**Standards.** TYPESCRIPT.md section 5 says nothing reads `process.env` outside the config module.
This change departs from it for the sign-in only: the SDK itself reads `ANTHROPIC_CONFIG_DIR`, `XDG_CONFIG_HOME`, `HOME`, `ANTHROPIC_PROFILE` and its federation variables, and the files under the config dir, because the owner asked for the sign-in the SDK finds on its own, and resolving it ourselves would copy the SDK's lookup.
Our own code still reads the environment only in `config.ts`, and the key path is unchanged.
TYPESCRIPT.md section 10 (secrets from the environment, through the config module) still holds for the key, and the sign-in's token never appears in our code or our logs.

**Test seams.**

- `runCli(argv, deps)` from `apps/cli/src/cli.ts`, as the earlier acceptance tests call it, with `deps.env` holding `ANTHROPIC_API_KEY` or not, and `deps.fetch` a replay of hand-written replies that also keeps the headers of every request it receives (as a `Headers` object or a plain object, whichever the SDK passes).
- The sign-in lives in the test process's own environment, not `deps.env`, because the SDK reads `process.env`. Before `runCli`, a test sets `process.env.ANTHROPIC_CONFIG_DIR` to a temporary folder and deletes `ANTHROPIC_PROFILE`, `ANTHROPIC_FEDERATION_RULE_ID` and `ANTHROPIC_ORGANIZATION_ID` from `process.env`. Each acceptance file runs in its own process, so this does not reach other files.
- A sign-in, for AC105, is two files in that folder:
  - `configs/default.json`: `{"version":"1.0","authentication":{"type":"user_oauth"}}`
  - `credentials/default.json`, with mode `0600` (the SDK refuses a credentials file that others can read or write): `{"version":"1.0","type":"oauth_token","access_token":"sk-ant-oat-acceptance-not-a-real-token"}`. With no `expires_at`, the SDK uses the token as it is and never refreshes it.
- "No sign-in", for AC106, is an empty folder.
- `acceptance/support.ts` changes: when it loads, it points `process.env.ANTHROPIC_CONFIG_DIR` at a new empty temporary folder and deletes the three variables above. Then no acceptance test finds the owner's own sign-in on the Mac. Without this, AC55's no-key case would find the owner's sign-in and send requests.
- `acceptance/ac55-prepare-refuses.test.ts` changes its `ANTHROPIC_API_KEY` unset case to AC106's line, and nothing else in it.
- `README.md` read as text, its `## Install` section taken from that heading to the next `## ` heading.

## Out of scope

- `make record` (`apps/cli/tests/record.ts`) still needs `ANTHROPIC_API_KEY`.
- `ANTHROPIC_AUTH_TOKEN`, workload identity federation, and a profile's own `base_url`.
- The site's Worker and the core: they take their model runner from the runtime and are unchanged.
- Any change to `flight seed` or `flight export`, which call no model.
- Upgrading `@anthropic-ai/sdk`.

## Assumptions

- SDK 1.12.0 supports the sign-in. I read this in its source in the installed package (`client.mjs`, `core/credentials.mjs`, `lib/credentials/credential-chain.mjs`, `user-oauth.mjs`), so no newer version, and no `package.json` or `package-lock.json` change, is needed.
- Where `ant auth login` writes comes from Anthropic's CLI authentication page (platform.claude.com/docs/en/cli-sdks-libraries/cli/authentication), not from running `ant`, which no agent may do. The owner should try `flight ask` once with the key unset after `ant auth login`.
- "No sign-in" means `loadCredentials()` finds no credentials file for the active profile. A config file left without credentials (as `ant auth logout` leaves it, by the docs) counts as no sign-in, so the owner gets AC106's line instead of an SDK error at the first request.
- The new line keeps the old one's start, `flight: ANTHROPIC_API_KEY is not set`, so it reads as an extension of the message people already know. The full line is still new, so AC55's no-key case changes.
- The key's header is whatever SDK 1.12.0 sends (it sends `Authorization: Bearer <key>`). AC105 checks only that the key is carried and the token is not, so it does not depend on the header's name.
- A sign-in that fails to read (a bad `ANTHROPIC_PROFILE`, malformed JSON) gets its own `could not read` line and no criterion, since it is an edge case of the SDK's own files.
- The SDK may refresh an expired sign-in and rewrite its credentials file, as `ant` itself does. This is the SDK keeping its own file, not Flight Recorder writing, and `docs/ARCHITECTURE.md`'s read-only rule now says so.
- `size: small`: three criteria. The only earlier acceptance files it changes, `acceptance/support.ts` and `acceptance/ac55-prepare-refuses.test.ts`, are named above, and no ADR is needed, since moving back to a key only is one edit.

## Later

- `make record` could use the sign-in too.
- `flight` could say which credential it used in its `flight: model=` record line.
