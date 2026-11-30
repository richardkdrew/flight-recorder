// AC32: ADRs 0001, 0002, 0003, 0004 and 0007 in `docs/adr/` each have the line `Status: accepted`, and none has a
// line starting `Status: proposed`.

import { test } from "node:test";
import assert from "node:assert/strict";

import { adrPath, linesOf, readRootFile } from "./front-door-support.ts";

for (const number of ["0001", "0002", "0003", "0004", "0007"]) {
  test(`AC32 ADR ${number} has the line Status: accepted and no line starting Status: proposed`, () => {
    const path = adrPath(number);
    const lines = linesOf(readRootFile(path));
    assert.ok(lines.some((line) => line.trim() === "Status: accepted"), `${path} has no line "Status: accepted"`);
    const proposed = lines.filter((line) => line.startsWith("Status: proposed"));
    assert.deepEqual(proposed, [], `${path} still has a line starting "Status: proposed"`);
  });
}
