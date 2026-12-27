# 0010: The site's prepared answers and retro are one JSON file that `flight prepare` writes from the published data set, and the owner checks

Status: accepted
Decided by: Richard Drew
Date: 2026-12-06

## Context

The site's live part starts with suggested questions and a retro.
`docs/ARCHITECTURE.md` already says their answers are worked out once and served as they are, so strangers cannot make the site spend.
The owner decided that this first live change holds only those prepared answers: they come from Flight Recorder, the way `flight export` makes the published data set, the owner checks them, and the site stores them as a file.
No model runs on the site for them, so the site needs neither Flight Recorder's core nor a spending cap, Turnstile or AI Gateway yet; how the site gets the core is left to the change that adds live questions.
Every answer must link to the events it used on the site's timeline, which gives each event its own anchor, `/timeline/#<event id>`.
An answer or a cause may cite a delivery id as well as an event id, and a delivery has no anchor of its own.
Once the site reads the file, changing its format means changing the site too.

## Decision

`flight prepare <data set> <file>` writes the prepared answers; it never publishes or commits, and the owner reads the file and copies it to the site's repository.

- It reads only the file it is given, which must be in the published data set's format (ADR 0008), loads it into an in-memory SQLite database, and runs the existing `ask()` for each suggested question and `retro()` once, with the CLI's model, `claude-sonnet-5-5`.
- The suggested questions are a constant in the core, `SUGGESTED_QUESTIONS`, so changing them is a change of its own.
- The file is one JSON object, keys sorted at every level and indented by two spaces: `format` (1), `dataSet` (its event count and the SHA-256 of its bytes), `model`, `prompts` (the hashes of the ask and retro prompts), `answers` (one per question, in order) and `retro` (the retro's facts as `retro()` returns them, and its causes and what went well).
- Every citation is written as `{ "id", "href" }`, where `href` is `/timeline/#<event id>`: the id itself for an event, and the earliest event of the delivery for a delivery id.
- An answer is kept only when it passes the existing citation check, or says "not enough data yet"; any other ending of any question, or of the retro, stops the command and writes nothing.
- A question or the retro whose reply is withheld or not in the expected form is run once more, with every check, before the command stops: one slip of the model's should not lose a run of six steps.
- Its retro's one request offers one tool, `answer`, whose input is the retro reply's form, and its first call is the reply, as a question's final reply is; a reply as JSON text is still accepted and checked. The tool is offered, not required: the model rejects `tool_choice` of type `tool` or `any`, so a slip into text is left to the one retry. This differs from ADR 0004's retro with no tools only here: `flight retro` and `flight propose` still offer none. Owners' runs showed a text reply holding a draft, then a corrected one, which no parser should pick between.

## Alternatives

- **Generate the answers on the site, at build time or on the first visit:** the site would need the core, the model key and a spending cap now, which the owner left to the live-questions change.
- **Store the answers as Markdown, as `flight retro` prints them:** the site would have to parse citations back out of text to link them, and could not show the retro step by step.
- **Leave ids bare and let the site turn delivery ids into anchors:** the site would need the delivery-to-event rule and the data set at render time; writing `href` here keeps the site's side to showing what the file holds.
- **Keep the questions that succeed and drop the ones that fail:** the site would silently lose a suggested question; rerunning costs a few cents and the owner sees a complete file.
- **Read the live log with `--log`:** the answers would rest on events the site does not have, and on notes the export has not filtered.

## Consequences

- Publishing an answer is a command the owner runs on the Mac, a file the owner reads, and a commit the owner makes in the site's repository; nothing reaches the site unread.
- `dataSet.sha256` ties the file to the exact data set it came from, so the site can refuse a file whose data set it does not hold.
- The answers are written by `claude-sonnet-5-5`, not the `claude-haiku-5-5` the site's live questions will use; the file names its model so the page can say which.
- Answer and cause texts are model output: the site must render them as text, never as HTML.
- A new data set needs a new prepared file, or the hrefs may point at events the site no longer shows.

## What enforces it

The acceptance tests of `docs/specs/prepared-answers.md`: AC49 for the file's shape, AC50 and AC51 for the answers and their links, AC59 that every cited id is an event id or a delivery id of the given file, AC52 for the retro, AC54 and AC55 that a failure or a bad data set writes nothing, and AC58 that a file `flight export` writes is accepted as it is.
The owner, at review of each prepared file.
