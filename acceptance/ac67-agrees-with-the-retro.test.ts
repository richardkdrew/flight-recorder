// AC67: on the log of AC60, for every change `flight retro` covers, its `build attempts` and `code review rounds` equal
// the facts' build attempts and code review rounds (sent back plus passed), and every wait in the facts is a row of
// that change's table with the same two event ids and the same Waited.

import { test } from "node:test";
import assert from "node:assert/strict";

import { COUNTED, COUNTED_DELIVERIES } from "./fixtures/counted.ts";
import { notEnoughData } from "./fixtures/replies.ts";
import { askFacts, entryOf, lastSegment, type Entry } from "./counted-support.ts";
import { changeHeadings, retro, retroSetup, sectionOf, tableRows, type Section } from "./retro-support.ts";
import { show } from "./support.ts";

/** Each change the retro covers: its section, and the facts' entry for its delivery. */
async function covered(): Promise<{ section: Section; entry: Entry }[]> {
  const { log, env } = retroSetup(COUNTED);
  const run = await retro(["--log", log], { env, replies: [notEnoughData("anything")] });
  assert.equal(run.code, 0, show(run));
  const { facts } = await askFacts(log, env, {});
  const headings = changeHeadings(run.stdout);
  assert.equal(headings.length, 5, `the retro should cover 5 changes\n${show(run)}`);
  assert.ok(headings.some((h) => h.startsWith("big-change ")), "fixture: the retro should cover big-change");
  return headings.map((heading) => {
    const delivery = COUNTED_DELIVERIES.find((d) => `${d.change} (${lastSegment(d.project)})` === heading);
    assert.ok(delivery, `no delivery for the section "${heading}"`);
    return { section: sectionOf(run, heading), entry: entryOf(facts, delivery.id) };
  });
}

test("AC67 the retro's build attempts and code review rounds equal the facts', for every change it covers", async () => {
  for (const { section, entry } of await covered()) {
    const line = section.lines.find((l) => l.startsWith("build attempts:"));
    const counts = /^build attempts: (\d+),.* code review rounds: (\d+),/.exec(line ?? "");
    assert.ok(counts, `${section.heading} has no counts line`);
    assert.equal(entry.build_attempts.count, Number(counts[1]), `${section.heading}: build attempts`);
    assert.equal(entry.code_reviews.sent_back + entry.code_reviews.passed, Number(counts[2]), `${section.heading}: code review rounds`);
  }
});

test("AC67 every wait in the facts is a row of the retro's table, with the same two event ids and the same Waited", async () => {
  for (const { section, entry } of await covered()) {
    const rows = tableRows(section);
    assert.ok(rows, `${section.heading} has no table`);
    assert.ok(entry.waits.length > 0, `${section.heading} has no waits in the facts`);
    for (const wait of entry.waits) {
      assert.ok(
        rows.some((row) => row[1] === wait.stop_id && row[3] === wait.answer_id && row[4] === wait.waited),
        `${section.heading} has no row for the wait ${JSON.stringify(wait)}`,
      );
    }
  }
});
