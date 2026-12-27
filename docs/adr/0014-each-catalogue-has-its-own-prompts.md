# 0014: Each catalogue has its own prompts, and orc's stay as they are

Status: accepted
Decided by: Richard Drew
Date: 2026-12-28
Supersedes: the sentence of 0013's Consequences that says `ask.md` and `retro.md` say which values apply to which log

## Context

ADR 0013 gives the core two catalogues, orc's and the factory's, chosen by the log.
Its Consequences say the model's prompts name each catalogue's values, so `ask.md` and `retro.md` say which apply to which log.
`flight prepare` writes the SHA-256 of `ask.md` and `retro.md` into the prepared file, and the site shows that file, which outcome 002's criterion 5 keeps unchanged.
Editing either prompt to name the factory's values changes those hashes, and so the prepared file.
ADR 0013 also deprecates orc's catalogue: it gets no new features, and it is removed once the site's data set comes from the factory's log.

## Decision

- Each catalogue has its own prompts: orc's are `prompts/ask.md`, `prompts/retro.md` and `prompts/propose.md`, and the factory's are prompts of their own, such as `prompts/ask-factory.md`.
- The catalogue the log chooses decides which prompt a command sends; the runtime reads both and passes them in, as it passes `ask.md` today.
- orc's prompts stay byte for byte as they are while orc's catalogue is kept, and are removed with it.
- `make pack-core` packs every prompt the core reads.

## Alternatives

- **One prompt for both catalogues, as 0013 first said:** it changes the prepared file's prompt hashes, which criterion 5 keeps unchanged, and it puts a deprecated catalogue's values beside the current one's in every request on a factory log.

## Consequences

- A request on a factory log holds only the factory's values, and one on orc's log only orc's.
- A change to the factory's prompt never changes the prepared file or the site.
- A new factory event type is added to `factory-catalogue.ts` and to the factory's prompts together; a unit test fails when the two differ.
- Removing orc's catalogue removes its prompts with it.

## What enforces it

The frozen tests of outcome 002, which compare the prepared file and orc's requests with today's, and AC94, which checks every prompt is in the packed core.
