# 0009: A retro filters each friction note as it reads it, for what it prints and what it sends the model

Status: accepted
Date: 2026-12-05
Supersedes: the part of 0004 that says the model receives friction notes as they are

## Context

Friction notes are the log's only free text, and the owner writes machine paths and sometimes email addresses in them.
`flight retro` printed them as the log holds them (issue #13), and sent them to the model the same way, as ADR 0004 records, so the model's causes, and a proposal drafted from them, could quote a folder on the owner's Mac.
`flight export` already replaces paths and email addresses in each note through `removePrivateDetail()` (ADR 0008).

## Decision

The retro passes each friction note through `removePrivateDetail(note, [])` once, where it reads the note from the log, before anything else uses it.
The facts it prints, the `<retro>` data it sends the model, and the events a proposal receives (which are the retro's data) all hold the filtered note: paths become `[path]` and email addresses `[email address]`; project names stay, since every section is already headed with its project.

## Alternatives

- **Filter only what is printed (the first draft):** the model would still receive paths and could quote them in its causes, which are printed, and a proposal could rest on them.
- **Filter the model's causes and the proposal after the reply:** the text would be checked after the provider had already received the paths, and a cause's sentence would be cut where the model quoted one.
- **Replace project names too, as the export does:** hides nothing in a retro whose sections name their projects, and makes notes harder to read.

## Consequences

- No path or email address from a note reaches the model provider or the terminal, in a retro or a proposal.
- The model reads `[path]` where the owner wrote a path, so a cause cannot point at a particular file; the note's other words are kept.
- Filtering is idempotent, so notes already filtered by `flight export` are unchanged when the site's retro reads the published data set.
- The note in the data is not the log's text, so the citation check still rests on ids, never on text.

## What enforces it

The acceptance tests of `docs/specs/retro-private-detail.md`: AC45 checks what `flight retro` and `flight propose` print, and AC46 every request they send the model.
