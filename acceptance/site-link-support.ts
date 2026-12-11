// Helpers for the site link's acceptance tests (docs/specs/site-link.md): the site's URL, the README's sections,
// and the Markdown link targets a line holds.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export const SITE = "https://flight-recorder-site.richardkdrew.workers.dev";
export const SITE_HOST = "flight-recorder-site.richardkdrew.workers.dev";

/** `README.md` as it was at commit d7071a9, before this change, copied byte for byte. */
export function readmeBefore(): string {
  return readFileSync(join(import.meta.dirname, "fixtures", "readme-d7071a9.md"), "utf8");
}

/** Reference definitions in the Markdown, by their lower-cased label. */
function definitions(markdown: string): Map<string, string> {
  const defs = new Map<string, string>();
  for (const m of markdown.matchAll(/^ {0,3}\[([^\]]+)\]:\s*<?([^\s>]+)>?/gm)) {
    const label = m[1]!.trim().toLowerCase();
    if (!defs.has(label)) defs.set(label, m[2]!);
  }
  return defs;
}

/**
 * The targets of the Markdown links on one line: inline links `[text](target)`, autolinks `<target>`, and
 * reference links `[text][label]`, `[label][]` or `[label]` resolved through the document's definitions.
 */
export function linkTargetsOnLine(line: string, document: string): string[] {
  const targets: string[] = [];
  for (const m of line.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g)) targets.push(m[1]!);
  for (const m of line.matchAll(/<(https?:\/\/[^>\s]+)>/g)) targets.push(m[1]!);
  if (/^ {0,3}\[[^\]]+\]:/.test(line)) return targets;
  const defs = definitions(document);
  for (const m of line.matchAll(/\[([^\]]+)\](?:\[([^\]]*)\])?(?!\()/g)) {
    const label = (m[2] ? m[2] : m[1]!).trim().toLowerCase();
    const target = defs.get(label);
    if (target !== undefined) targets.push(target);
  }
  return targets;
}

/** The lines before the first line that starts with `## `. */
export function linesBeforeFirstSection(markdown: string): string[] {
  const lines = markdown.split("\n");
  const first = lines.findIndex((line) => line.startsWith("## "));
  return first === -1 ? lines : lines.slice(0, first);
}

/** The lines of the section headed exactly `heading`, from that heading up to the next `## ` heading, or undefined. */
export function sectionLines(markdown: string, heading: string): string[] | undefined {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.replace(/\r$/, "").trimEnd() === heading);
  if (start === -1) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  return [lines[start]!, ...(end === -1 ? rest : rest.slice(0, end))];
}
