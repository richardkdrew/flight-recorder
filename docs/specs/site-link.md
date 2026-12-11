---
title: The site link
status: approved
size: small
criteria:
  - id: AC72
    kind: new
    text: "In `README.md`, before its first `## ` heading, a line holds a Markdown link whose target is exactly `https://flight-recorder-site.richardkdrew.workers.dev`, and that same line holds `deliveries`, `stories` and `prepared answers`."
  - id: AC73
    kind: new
    text: "In `README.md`, the `## How it was built` section (from that heading up to the next `## ` heading) has a line holding a Markdown link whose target is exactly `https://flight-recorder-site.richardkdrew.workers.dev`."
  - id: AC74
    kind: existing
    text: "Exactly two lines of `README.md` hold `flight-recorder-site.richardkdrew.workers.dev`, and with those two lines removed, `README.md` is byte for byte the `README.md` of commit `d7071a9`, as it was before this change."
questions: []
---

# The site link

## What

Someone opening the README sees, in its first paragraph, a link to the public site, which shows this project's own deliveries, stories and prepared answers.
The "How it was built" section links to the site too.
Nothing else in the README changes.

## Approach

Two added lines in `README.md` and nothing else. The README already puts one sentence on each line, so each addition is one new line inside an existing paragraph, with no new blank line or heading:

1. After line 5 (`Flight Recorder was built by orc too, so its own changes are in the log it reads.`), as the last line of the first paragraph:
   `The [public site](https://flight-recorder-site.richardkdrew.workers.dev) shows this project's own deliveries, stories and prepared answers.`
2. After line 78 (the line linking to the merged pull requests), in `## How it was built`:
   `The [public site](https://flight-recorder-site.richardkdrew.workers.dev) shows the same deliveries, with stories and prepared answers.`

The URL is written exactly as the owner gave it, with no trailing slash.
Neither line copies a line of `docs/ARCHITECTURE.md`, so AC27's check against copied lines still passes, and Prettier leaves both lines as they are.
No code, dependency, manifest, CI or lint setting changes; `docs/ARCHITECTURE.md` and `docs/adr/` are unchanged, since this records no decision.
The owner's standards say nothing about README content, so nothing here follows or departs from them.

Test seams:

- AC72, AC73, AC74: read `README.md` at the repository's root as text.
- AC74 compares against the README's text before this change, copied into the test file from commit `d7071a9`, since CI's shallow checkout has no history to read it from.

## Out of scope

- Any other change to `README.md`, including the wording of the lines around the two new ones.
- The site's URL in `docs/ARCHITECTURE.md`, `AGENTS.md` or anywhere else.
- The repository's homepage setting on GitHub.
- Anything in `flight-recorder-site`.

## Assumptions

- "Near the top" means the first paragraph, before `## What it does`; the line goes after the paragraph's third sentence rather than after the pitch line, so the pitch stays where it is, on its own.
- The link text is `public site` in both places, and the sentences are mine; reword them freely, since the criteria check only the link, its place and, at the top, the words `deliveries`, `stories` and `prepared answers`.
- The link target is the exact URL with no trailing slash; the criteria check it exactly.
- AC74 freezes the rest of the README as it is now, which is how "change nothing else" is checked. A later change that edits the README must say it replaces AC74, so its test can be updated.
- This is `size: small`: it changes no earlier acceptance file, and AC27 keeps passing as it is.

## Later

- Set the repository's homepage on GitHub to the site's URL (`gh repo edit richardkdrew/flight-recorder --homepage https://flight-recorder-site.richardkdrew.workers.dev`), as the front-door spec's Later already suggests.
