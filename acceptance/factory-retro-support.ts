// Helpers for outcome 002's acceptance tests of `flight retro` and `flight propose` on a factory log.
//
// The outcome does not say how the retro prints a factory delivery, so this is the form these tests read:
//
// - One `## ` section per delivery covered, which holds the delivery's name, `<project>/<outcome>`, in its heading or
//   its text, and no other covered delivery's name.
// - The section's counts, each written `<label>: <n>` as an orc section's are, under the labels in LABELS, which are
//   the names of `delivery_facts`' totals. A count of 0 may be left out.
// - The id of every event it counts, anywhere in the section.
// - One line for each stop (a table's row or a list's item), holding the stop's id and reason and, when it was
//   allowed, `owner` or `chief` for who allowed it and that decision's id.
//
// The data the model receives is in `<retro>`, as for orc's: one entry per delivery, with its `delivery`, its `events`
// and its `facts`, which hold what `delivery_facts` returns for it.

import assert from "node:assert/strict";

import type { Event } from "./fixtures/events.ts";
import { notEnoughData, type Reply } from "./fixtures/replies.ts";
import { changeHeadings, retro, retroData, retroSetup, sections, type Section } from "./retro-support.ts";
import { show, type Run } from "./support.ts";

export const FACTORY_V3_REPO = "richardkdrew/agentic-software-factory-v3";

export const LABELS = {
  build_attempts: /build attempts/,
  reviews_sent_back: /reviews sent back/,
  reviews_passed: /reviews passed/,
  blocking: /blocking/,
  should_fix: /should[ _-]fix/,
  observation: /observations?/,
  stops: /stops/,
  decisions_by_owner: /decisions by (?:the )?owner/,
  decisions_by_chief: /decisions by (?:the )?chief/,
} as const;

/** `flight retro <args>` on a new log of `events`; with no reply given, the model says there is not enough data. */
export async function factoryRetro(events: readonly Event[], args: string[] = [], replies: readonly Reply[] = [notEnoughData("nothing: this run only reads the sections")]) {
  const { log, env } = retroSetup(events);
  const run = await retro([...args, "--log", log], { env, replies });
  assert.equal(run.code, 0, show(run));
  return { run, log, env };
}

const NAME = /[\w.-]+\/\d{3}-[\w-]+/g;

/** The section's lines, its heading first, with Markdown's escapes, code spans and bold marks removed. */
export const plainLines = (section: Section): string[] => [section.heading, ...section.lines].map((l) => l.replace(/\\(?=[^\w\s])/g, "").replace(/[`*]/g, ""));

/** The deliveries the change sections are about, in the order printed; fails when a section names none, or two. */
export function deliveriesOf(run: Run): string[] {
  return deliverySections(run).map(([name]) => name);
}

function deliverySections(run: Run): [name: string, section: Section][] {
  const headings = new Set(changeHeadings(run.stdout));
  return sections(run.stdout)
    .filter((s) => headings.has(s.heading) && !s.heading.startsWith("Proposal: "))
    .map((section) => {
      const names = [...new Set(plainLines(section).flatMap((l) => l.match(NAME) ?? []))];
      assert.equal(names.length, 1, `the section "## ${section.heading}" should name one delivery, <project>/<outcome>, and names ${names.join(", ") || "none"}\n${show(run)}`);
      return [names[0]!, section];
    });
}

/** The lines of the one section about the delivery `name`. */
export function linesAbout(run: Run, name: string): string[] {
  const found = deliverySections(run).filter(([of]) => of === name);
  assert.equal(found.length, 1, `one section should be about ${name}\n${show(run)}`);
  return plainLines(found[0]![1]);
}

/** Fails unless the section gives `expected` for the label: `<label>: <n>`, or nothing for 0. */
export function assertCount(lines: readonly string[], label: keyof typeof LABELS, expected: number, where: string): void {
  // The label starts a line or follows punctuation, so "stops" is not read from "rule stops: 1".
  const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}\\s])\\s*(?:${LABELS[label].source}):\\s*(\\d+)`, "giu");
  const given = lines.flatMap((l) => [...l.matchAll(pattern)].map((m) => Number(m[1])));
  if (expected === 0 && given.length === 0) return;
  assert.ok(given.includes(expected), `${where}: "${label.replaceAll("_", " ")}: ${String(expected)}" is not in the section, which gives ${given.join(", ") || "no such count"}:\n${lines.join("\n")}`);
}

export type RetroEntry = { delivery: string; events: { id: string; delivery: string | null }[]; facts: Record<string, unknown> };

/** The `<retro>` data of the one request the run sent the model. */
export function dataOf(run: Run): Record<string, unknown> {
  assert.equal(run.requests.length, 1, `flight retro should send the model one request\n${show(run)}`);
  return retroData(run.requests[0]!).value as Record<string, unknown>;
}

/** The entries of the run's `<retro>` data, one per delivery covered. */
export function entriesOf(run: Run): RetroEntry[] {
  const value = dataOf(run);
  const entries = Object.values(value)
    .filter((list) => Array.isArray(list))
    .flat()
    .filter((e): e is RetroEntry => e !== null && typeof e === "object" && "facts" in e && "delivery" in e);
  assert.ok(entries.length > 0, `the <retro> data has no entry with a delivery and its facts: ${JSON.stringify(value).slice(0, 400)}`);
  return entries;
}
