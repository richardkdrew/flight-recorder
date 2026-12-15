// AC83 (existing): on the log of AC60, `delivery_facts` with {} returns the same result, byte for byte, as before this
// change, and every wait in it is still a row of that change's table in `flight retro`, with the same two event ids
// and the same Waited. fixtures/counted-facts-before.json is the result it returned before this change, with
// escalation_kinds (AC110) and escalation_answers (AC113) added since; AC113 replaces the first test, which reads it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { COUNTED, COUNTED_DELIVERIES } from "./fixtures/counted.ts";
import { notEnoughData } from "./fixtures/replies.ts";
import { askFacts, entryOf, factsFor, lastSegment } from "./counted-support.ts";
import { changeHeadings, retro, retroSetup, sectionOf, tableRows } from "./retro-support.ts";
import { show } from "./support.ts";

const BEFORE = readFileSync(join(import.meta.dirname, "fixtures", "counted-facts-before.json"), "utf8");

test("AC83 on the log of AC60 delivery_facts with {} returns the same result, byte for byte, as before this change, with escalation_kinds and escalation_answers added since", async () => {
  const { text } = await factsFor(COUNTED);
  assert.equal(text, BEFORE);
});

test("AC83 every wait in delivery_facts' result is still a row of that change's table in flight retro, with the same two ids and Waited", async () => {
  const { log, env } = retroSetup(COUNTED);
  const run = await retro(["--log", log], { env, replies: [notEnoughData("anything")] });
  assert.equal(run.code, 0, show(run));
  const { facts } = await askFacts(log, env, {});
  const headings = changeHeadings(run.stdout);
  assert.equal(headings.length, 5, `the retro should cover 5 changes\n${show(run)}`);
  for (const heading of headings) {
    const delivery = COUNTED_DELIVERIES.find((d) => `${d.change} (${lastSegment(d.project)})` === heading);
    assert.ok(delivery, `no delivery for the section "${heading}"`);
    const rows = tableRows(sectionOf(run, heading));
    assert.ok(rows, `${heading} has no table`);
    const entry = entryOf(facts, delivery.id);
    assert.ok(entry.waits.length > 0, `${heading} has no waits in the facts`);
    for (const wait of entry.waits) {
      assert.ok(
        rows.some((row) => row[1] === wait.stop_id && row[3] === wait.answer_id && row[4] === wait.waited),
        `${heading} has no row for the wait ${JSON.stringify(wait)}`,
      );
    }
  }
});
