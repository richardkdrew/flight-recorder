// A retro as Markdown: the change sections from the code's facts, then, when the model's causes passed the
// citation check, the causes that repeat and what went well. Text from the log or the model is untrusted:
// control characters are removed, newlines become spaces, Markdown syntax is escaped so it prints as written,
// and `|` is escaped in table cells.

import { catalogueOf, type RetroTerms } from "./catalogue.ts";
import { waitedText, type RetroRow } from "./delivery-events.ts";
import type { FactoryDeliveryFacts } from "./factory-facts.ts";
import type {
  FactoryRetroChange,
  RetroChange,
  RetroFacts,
  RetroNote,
  RetroResult,
} from "./retro.ts";

// Control characters, newlines and tabs included, so untrusted text stays on its line and cannot drive a terminal.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;

/** Untrusted text on one line, with control characters removed. */
export function oneLine(text: string): string {
  return text
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(CONTROL, "")
    .trim();
}

// Characters that start inline Markdown anywhere in a line: a backslash escape, code, emphasis, links and
// images, raw HTML and `<...>` autolinks, entities and strikethrough. `|` means something only in a table,
// so `cell` escapes it there: escaping it here too would make `\\|` in a cell, which ends the cell.
const INLINE = /[\\`*_[\]<>&~]/g;

/**
 * Untrusted text as Markdown that prints as written: on one line, with inline syntax escaped, a leading
 * `#`, `+`, `-` or `1.` escaped so it does not start a heading or list inside the line it is put in, and
 * bare URLs and email addresses broken up so GitHub-flavoured Markdown does not turn them into links.
 */
export function markdownText(text: string): string {
  return oneLine(text)
    .replace(INLINE, "\\$&")
    .replace(/^[#+-]/, "\\$&")
    .replace(/^(\d+)([.)])/, "$1\\$2")
    .replace(/:(?=\/\/)/g, "\\:")
    .replace(/\b(www)\./gi, "$1\\.")
    .replaceAll("@", "\\@");
}

/** An id or other value as inline code. */
export const code = (text: string): string =>
  `\`${oneLine(text).replaceAll("`", "")}\``;

/** Text for a table cell. */
const cell = (text: string): string => text.replaceAll("|", "\\|");

/** The day of a time in UTC, YYYY-MM-DD; the time as it is when it does not parse. */
export function day(time: string): string {
  const date = new Date(time);
  return Number.isNaN(date.getTime())
    ? markdownText(time)
    : date.toISOString().slice(0, 10);
}

export const plural = (n: number, one: string, many: string): string =>
  `${String(n)} ${n === 1 ? one : many}`;

function title(facts: RetroFacts, words: RetroTerms["words"]): string {
  const n = facts.changes.length;
  const since = facts.since === null ? "" : ` since ${facts.since}`;
  const first = facts.changes[0];
  const last = facts.changes.at(-1);
  if (!first || !last)
    return `# Retro: no ${words.many} ${words.accepted}${since}`;
  const range = `${day(first.accepted.time)} to ${day(last.accepted.time)}`;
  const leftOut = facts.leftOut
    ? `; the ${String(n)} most recent${since}, leaving out older ones`
    : "";
  return `# Retro: ${plural(n, words.one, words.many)} ${words.accepted} ${range}${leftOut}`;
}

function stopCells(row: RetroRow): [string, string] {
  switch (row.stop.kind) {
    case "escalated":
      return [
        `escalated: ${markdownText(row.stop.escalation)} (${markdownText(row.stop.count)})`,
        code(row.stop.id),
      ];
    case "command":
      return [
        `${markdownText(row.stop.command)} ended: ${markdownText(row.stop.outcome)}`,
        code(row.stop.id),
      ];
    case "none":
      return ["(none recorded)", ""];
  }
}

function noteItem(note: RetroNote): string {
  const text = note.note === null ? "(no note)" : markdownText(note.note);
  return `- ${text} (${code(note.id)})`;
}

const noteLines = (notes: readonly RetroNote[]): string[] =>
  notes.length === 0
    ? ["Friction notes: none.", ""]
    : ["Friction notes:", "", ...notes.map(noteItem), ""];

function changeSection(change: RetroChange): string[] {
  const name =
    change.change === null ? "(no change name)" : markdownText(change.change);
  const project =
    change.project === null ? "no project" : markdownText(change.project);
  const c = change.counts;
  return [
    `## ${name} (${project})`,
    "",
    `Delivery ${code(change.delivery)}, accepted ${day(change.accepted.time)} (${code(change.accepted.id)}).`,
    "",
    `build attempts: ${String(c.buildAttempts)}, spec review rounds: ${String(c.specReviews)}, code review rounds: ${String(c.codeReviews)}, rule stops: ${String(c.ruleStops)}, timeouts: ${String(c.timeouts)}`,
    "",
    "| Stop | Event | Your answer | Event | Waited |",
    "|---|---|---|---|---|",
    ...change.rows.map((row) => {
      const cells = [
        ...stopCells(row),
        markdownText(row.answer),
        code(row.answerId),
        row.waitedMinutes === null ? "" : waitedText(row.waitedMinutes),
      ];
      return `| ${cells.map(cell).join(" | ")} |`;
    }),
    "",
    ...noteLines(change.notes),
  ];
}

const ids = (cites: readonly string[]): string => cites.map(code).join(", ");

/** What a count rests on, in brackets after it; nothing for a count of 0. */
const inBrackets = (text: string): string => (text === "" ? "" : ` (${text})`);

/** `owner` or `chief`, as a reader is told it. */
function whoText(who: string): string {
  if (who === "owner") return "the Owner";
  if (who === "chief") return "the Chief";
  return markdownText(who);
}

/** A row for each stop: what it was for, who had to decide it, who allowed it, and how long it waited on the Owner. */
function stopRows({ stops, waits }: FactoryDeliveryFacts): string[] {
  return stops.map((stop) => {
    const kinds = stop.kinds.length === 0 ? "" : `: ${stop.kinds.join(", ")}`;
    const count = stop.count === null ? "" : ` (${String(stop.count)})`;
    const wait = waits.find((w) => w.stop_id === stop.id);
    // The Owner's next decision on the task may be another than the one that allowed the stop; then it is named.
    const answer =
      wait === undefined || wait.answer_id === stop.allowed_id
        ? ""
        : `, until ${markdownText(wait.answer)} ${code(wait.answer_id)}`;
    const cells = [
      `${markdownText(`${stop.reason}${kinds}`)}${count}`,
      code(stop.id),
      markdownText(stop.task ?? ""),
      whoText(stop.whose),
      stop.allowed_by === null ? "no one" : whoText(stop.allowed_by),
      stop.allowed_id === null ? "" : code(stop.allowed_id),
      wait === undefined ? "" : `${wait.waited}${answer}`,
    ];
    return `| ${cells.map(cell).join(" | ")} |`;
  });
}

/** The section of an outcome on the factory's log: its counts, each with its events' ids, and its stops. */
function outcomeSection({
  accepted,
  delivery,
  facts,
  notes,
}: FactoryRetroChange): string[] {
  const { build_attempts, decisions, reviews, stops, tasks } = facts;
  const about =
    tasks.length === 0 ? "" : `, tasks ${tasks.map(markdownText).join(", ")}`;
  const runs = ids(build_attempts.runs.map((r) => r.id));
  const rounds = reviews.rounds
    .map((r) => `${code(r.id)} ${markdownText(r.verdict)}`)
    .join(", ");
  return [
    `## ${markdownText(delivery)}`,
    "",
    `Made Complete ${day(accepted.time)} (${code(accepted.id)})${about}.`,
    "",
    `- build attempts: ${String(build_attempts.count)}${inBrackets(runs)}`,
    `- reviews sent back: ${String(reviews.sent_back)}, reviews passed: ${String(reviews.passed)}${inBrackets(rounds)}`,
    `- findings of these reviews: blocking: ${String(reviews.blocking)}, should fix: ${String(reviews.should_fix)}, observations: ${String(reviews.observation)}`,
    `- decisions by the Owner: ${String(decisions.owner.count)}${inBrackets(ids(decisions.owner.ids))}`,
    `- decisions by the Chief: ${String(decisions.chief.count)}${inBrackets(ids(decisions.chief.ids))}`,
    `- stops: ${String(stops.length)}`,
    "",
    ...(stops.length === 0
      ? []
      : [
          "| Stop | Event | Task | To decide | Allowed by | Event | Waited on the Owner |",
          "|---|---|---|---|---|---|---|",
          ...stopRows(facts),
          "",
        ]),
    ...noteLines(notes),
  ];
}

/** The retro's Markdown, for stdout: the sections are printed whether or not the model's part succeeded. */
export function renderRetro(result: RetroResult): string {
  const facts = result.ok ? result.value : result.error;
  const { words } = catalogueOf(facts).retro;
  const lines = [
    title(facts, words),
    "",
    ...(facts.catalogue === "factory"
      ? facts.changes.flatMap(outcomeSection)
      : facts.changes.flatMap(changeSection)),
  ];
  if (facts.otherNotes.length > 0) {
    lines.push(
      "## Other friction notes",
      "",
      ...facts.otherNotes.map(noteItem),
      "",
    );
  }
  if (result.ok) {
    const outcome = result.value;
    if (outcome.kind === "not_enough_data") {
      lines.push(`not enough data yet: ${markdownText(outcome.needs)}`, "");
    } else {
      lines.push("## Causes that repeat", "");
      if (outcome.causes.length === 0) {
        lines.push(`No cause repeats across these ${words.many}.`);
      }
      for (const [i, cause] of outcome.causes.entries()) {
        lines.push(
          `${String(i + 1)}. ${markdownText(cause.text)} (${plural(cause.changes, words.one, words.many)}, ${plural(cause.events, "event", "events")}): ${ids(cause.cites)}`,
        );
      }
      lines.push("", "## What went well", "");
      if (outcome.wentWell.length === 0) lines.push("Nothing to note.");
      // The text, one space, then its ids: no colon, since the text often ends in a full stop.
      for (const item of outcome.wentWell) {
        lines.push(`- ${markdownText(item.text)} ${ids(item.cites)}`);
      }
      lines.push("");
    }
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
