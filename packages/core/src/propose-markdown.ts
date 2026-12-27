// A proposal as Markdown, printed after the retro, and as the issue it may become: the issue's body is the
// printed section without its heading, so what the owner reads is what is posted. The model's text goes
// through markdownText(), as a retro's causes do; the issue's title is plain text on one line.

import { catalogueOf } from "./catalogue.ts";
import type { Proposal } from "./propose.ts";
import { code, day, markdownText, oneLine, plural } from "./retro-markdown.ts";

/** What is printed when the retro printed `## Causes that repeat` with no cause in it. */
export const NO_CAUSE_TO_PROPOSE =
  "not enough data yet: a proposal needs at least one cause that repeats";

/** The line printed when the proposal's reply says the causes cannot support one. */
export function renderProposalNeeds(needs: string): string {
  return `not enough data yet: ${markdownText(needs)}\n`;
}

export interface RenderedProposal {
  /** The `## Proposal: <title>` section, for stdout. */
  readonly markdown: string;
  /** The issue's title: the title on one line, control characters removed, not escaped. */
  readonly title: string;
  /** The issue's body: the section without its heading line and the blank lines around it. */
  readonly body: string;
  /** Where the issue is opened: the repository of the factory whose log the proposal rests on. */
  readonly repository: string;
}

/**
 * The proposal's title as plain text for `gh --title`: every run of whitespace, tabs and newlines included,
 * becomes one space, then the other control characters are removed, so no tab or control character reaches
 * the issue and words a tab separated stay apart.
 */
export function issueTitle(text: string): string {
  return oneLine(text.replace(/\s+/g, " "));
}

export function renderProposal(proposal: Proposal): RenderedProposal {
  const title = issueTitle(proposal.title);
  const d = proposal.drafted;
  const { repository, retro } = catalogueOf(proposal);
  const { one, many, accepted } = retro.words;
  const counts = `${plural(proposal.changes, one, many)}, ${plural(proposal.events, "event", "events")}`;
  const body = [
    `The problem: ${markdownText(proposal.problem)}`,
    "",
    `The change: ${markdownText(proposal.change)}`,
    "",
    `Rests on (${counts}): ${proposal.cites.map(code).join(", ")}`,
    "",
    `Drafted by Flight Recorder (${code(d.model)}, prompt ${code(d.promptHash.slice(0, 12))}) from a retro of ${plural(d.changes, one, many)} ${accepted} ${day(d.firstAccepted)} to ${day(d.lastAccepted)}; the ids are events in the factory's log.`,
  ].join("\n");
  return {
    markdown: `## Proposal: ${markdownText(title)}\n\n${body}\n`,
    title,
    body,
    repository,
  };
}
