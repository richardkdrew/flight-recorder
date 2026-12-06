// AC59: in a file `flight prepare` writes, the id of every citation, in answers and in the retro's causes and
// what went well, equals the id or the delivery of a line of the <data set> it was given, and the event id in
// every href equals the id of a line of that <data set>.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { citationsIn, linesOf, preparedRun } from "./prepare-support.ts";

test("AC59 every citation's id is the id or the delivery of a line of the data set given", async () => {
  const { prepared, dataSet } = await preparedRun();
  const lines = linesOf(readFileSync(dataSet, "utf8"));
  const known = new Set(lines.flatMap((l) => (l.delivery === null ? [l.id] : [l.id, l.delivery])));
  const all = citationsIn(prepared);
  assert.ok(all.length > 0, "the file holds no citation");
  for (const { where, citation } of all) {
    const id = (citation as { id?: unknown }).id;
    assert.ok(typeof id === "string" && known.has(id), `${where}: ${JSON.stringify(citation)} cites no id or delivery of the data set`);
  }
});

test("AC59 the event id in every href is the id of a line of the data set given", async () => {
  const { prepared, dataSet } = await preparedRun();
  const ids = new Set(linesOf(readFileSync(dataSet, "utf8")).map((l) => l.id));
  const all = citationsIn(prepared);
  assert.ok(all.length > 0, "the file holds no citation");
  for (const { where, citation } of all) {
    const href = (citation as { href?: unknown }).href;
    const match = typeof href === "string" ? /^\/timeline\/#([0-9a-f]{32})$/.exec(href) : null;
    assert.ok(match, `${where}: href ${JSON.stringify(href)} is not /timeline/#<event id>`);
    assert.ok(ids.has(match[1]!), `${where}: href ${String(href)} names no event of the data set`);
  }
});
