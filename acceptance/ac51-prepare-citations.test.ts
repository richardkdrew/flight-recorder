// AC51: every citation in the file, in answers and in the retro's causes and what went well, is an object with
// exactly the keys href and id: an event id links to /timeline/#<that id>; a delivery id to
// /timeline/#<the id of that delivery's earliest event>, by time and then by line order in the data set.

import { test } from "node:test";
import assert from "node:assert/strict";

import { EARLIEST, IDS, PREPARE_LINES, P, Q, R } from "./fixtures/prepare.ts";
import { citationsIn, hrefFor, preparedRun, type Prepared } from "./prepare-support.ts";

function citationOf(prepared: Prepared, id: string): Record<string, unknown>[] {
  return citationsIn(prepared)
    .map((c) => c.citation as Record<string, unknown>)
    .filter((c) => c !== null && typeof c === "object" && c.id === id);
}

test("AC51 the file holds citations in answers, in the retro's causes and in what went well", async () => {
  const { prepared } = await preparedRun();
  const where = citationsIn(prepared).map((c) => c.where.replace(/\[\d+\]/g, ""));
  for (const place of ["answers.cites", "retro.causes.cites", "retro.wentWell.cites"]) {
    assert.ok(where.includes(place), `no citation found in ${place}`);
  }
});

test("AC51 every citation is an object with exactly the keys href and id", async () => {
  const { prepared } = await preparedRun();
  const all = citationsIn(prepared);
  assert.ok(all.length > 0, "the file holds no citation");
  for (const { where, citation } of all) {
    assert.ok(citation !== null && typeof citation === "object" && !Array.isArray(citation), `${where} is not an object: ${JSON.stringify(citation)}`);
    assert.deepEqual(Object.keys(citation).sort(), ["href", "id"], `${where} keys: ${JSON.stringify(citation)}`);
  }
});

test("AC51 a cited event id links to /timeline/#<that id>", async () => {
  const { prepared } = await preparedRun();
  const events = citationsIn(prepared).filter((c) => PREPARE_LINES.some((l) => l.id === (c.citation as { id?: unknown }).id));
  assert.ok(events.length > 0, "the file cites no event id");
  for (const { where, citation } of events) {
    const { id, href } = citation as { id: string; href: unknown };
    assert.equal(href, `/timeline/#${id}`, `${where}`);
  }
});

test("AC51 a cited delivery id links to its earliest event by time, though that event is not its first line", async () => {
  const { prepared } = await preparedRun();
  const cited = citationOf(prepared, R);
  assert.ok(cited.length > 0, "the file does not cite delivery R");
  for (const c of cited) assert.equal(c.href, `/timeline/#${IDS.r1}`, "delivery R's earliest event is r1 (14:00), not r2, its first line (14:30)");
});

test("AC51 a cited delivery id whose earliest events share a time links to the one on the earlier line", async () => {
  const { prepared } = await preparedRun();
  const cited = citationOf(prepared, Q);
  assert.ok(cited.length > 0, "the file does not cite delivery Q");
  for (const c of cited) assert.equal(c.href, `/timeline/#${IDS.qa}`, "delivery Q's earliest events are qa and qb (11:00); qa's line comes first");
});

test("AC51 every cited delivery id links to its earliest event, as worked out from the data set", async () => {
  const { prepared } = await preparedRun();
  const deliveries = citationsIn(prepared).filter((c) => [P, Q, R].includes((c.citation as { id?: unknown }).id as string));
  assert.ok(deliveries.length > 0, "the file cites no delivery id");
  for (const { where, citation } of deliveries) {
    const { id, href } = citation as { id: string; href: unknown };
    assert.equal(href, hrefFor(PREPARE_LINES, id), where);
    assert.equal(href, `/timeline/#${EARLIEST[id]}`, where);
  }
});
