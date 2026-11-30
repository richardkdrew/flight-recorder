// AC33: `docs/specs/flight-propose.md` holds neither `0005` nor `0006`, and its Assumptions hold `ADR 0007`.
// Its Assumptions are the lines from `## Assumptions` to the next `## ` heading.

import { test } from "node:test";
import assert from "node:assert/strict";

import { linesOf, readRootFile } from "./front-door-support.ts";

const SPEC = "docs/specs/flight-propose.md";

function assumptions(text: string): string {
  const lines = linesOf(text);
  const start = lines.findIndex((line) => line.trim() === "## Assumptions");
  if (start < 0) throw new Error(`${SPEC} has no "## Assumptions" section`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n");
}

test("AC33 flight-propose.md holds neither 0005 nor 0006, and its Assumptions hold ADR 0007", () => {
  const text = readRootFile(SPEC);
  const naming = linesOf(text)
    .map((line, i) => ({ line, number: i + 1 }))
    .filter(({ line }) => line.includes("0005") || line.includes("0006"));
  assert.deepEqual(
    naming.map(({ number, line }) => `${String(number)}: ${line}`),
    [],
    `${SPEC} still holds 0005 or 0006`,
  );
  assert.ok(assumptions(text).includes("ADR 0007"), `${SPEC}'s Assumptions do not hold "ADR 0007"`);
});
