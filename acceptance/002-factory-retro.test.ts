// Outcome 002, criteria 2, 4, 6 and 7, for `flight retro` on a factory log: which outcomes it covers, that two
// projects' outcomes of the same name are two sections, what each section and the model's data count, and that the
// types the factory no longer writes, and orc's, change nothing. factory-retro-support.ts says what form is read.

import { test } from "node:test";
import assert from "node:assert/strict";

import { COUNTED } from "./fixtures/counted.ts";
import type { Event } from "./fixtures/events.ts";
import { A, B, EXPECTED, FACTORY, inLogOrder, ORC_EVENTS, RETIRED_EVENTS } from "./fixtures/factory.ts";
import {
  COVERED,
  FILTERED_TITLE,
  manyComplete,
  NOT_COVERED,
  ORC_ACCEPTANCES,
  ORC_NOTE,
  PLAIN_NOTE,
  PRIVATE_NOTE,
  RANGE,
  RETRO,
  RETRO_EVENTS_OF,
  RETRO_ON_FACTORY,
  SMALL,
  SPANS_NAMES,
  SPANS_ONE,
  SPANS_TWO,
  WAITED,
  WENT_WELL_ITEM,
} from "./fixtures/factory-retro.ts";
import { systemText } from "./counted-support.ts";
import { factoryFacts, sorted } from "./factory-log-support.ts";
import { assertCount, dataOf, deliveriesOf, entriesOf, factoryRetro, linesAbout } from "./factory-retro-support.ts";
import { CAUSES, changeHeadings, itemsWith, sectionOf, sections, WENT_WELL } from "./retro-support.ts";
import { lines, show } from "./support.ts";

// ---------------------------------------------------------------------------------------------------------
// Criterion 2.

test("002.2 each section of flight retro counts its outcome's build attempts, reviews and findings, stops, and the Owner's and the Chief's decisions", async () => {
  const { run } = await factoryRetro(RETRO);
  for (const name of COVERED) {
    const { runs, reviews, stops, decisions } = EXPECTED[name]!;
    const section = linesAbout(run, name);
    assertCount(section, "build_attempts", runs.length, name);
    assertCount(section, "reviews_sent_back", reviews.sent_back, name);
    assertCount(section, "reviews_passed", reviews.passed, name);
    assertCount(section, "blocking", reviews.blocking, name);
    assertCount(section, "should_fix", reviews.should_fix, name);
    assertCount(section, "observation", reviews.observation, name);
    assertCount(section, "stops", stops.length, name);
    assertCount(section, "decisions_by_owner", decisions.owner.length, name);
    assertCount(section, "decisions_by_chief", decisions.chief.length, name);
  }
});

test("002.2 each section of flight retro holds the id of every event it counts", async () => {
  const { run } = await factoryRetro(RETRO);
  for (const name of COVERED) {
    const { runs, reviews, stops, decisions } = EXPECTED[name]!;
    const text = linesAbout(run, name).join("\n");
    const missing = (ids: readonly string[]): string[] => ids.filter((id) => !text.includes(id));
    assert.deepEqual(missing(runs.map((r) => r.id)), [], `${name}: build attempts not in its section\n${text}`);
    assert.deepEqual(missing(reviews.rounds.map((r) => r.id)), [], `${name}: reviews not in its section\n${text}`);
    assert.deepEqual(missing(stops.map((s) => s.id)), [], `${name}: stops not in its section\n${text}`);
    assert.deepEqual(missing([...decisions.owner, ...decisions.chief]), [], `${name}: decisions not in its section\n${text}`);
  }
});

test("002.2 each section of flight retro has a line for each stop with its reason and who allowed it, with that decision's id, and how long the Owner's took", async () => {
  const { run } = await factoryRetro(RETRO);
  for (const name of COVERED) {
    const { stops, decisions, waits } = EXPECTED[name]!;
    const section = linesAbout(run, name);
    const all = [...decisions.owner, ...decisions.chief];
    for (const stop of stops) {
      const found = section.some(
        (l) =>
          l.includes(stop.id) &&
          l.includes(stop.reason) &&
          (stop.allowed_id === null
            ? !all.some((id) => l.includes(id))
            : l.includes(stop.allowed_id) && new RegExp(`\\b${stop.allowed_by!}\\b`, "i").test(l)),
      );
      assert.ok(found, `${name}: no line gives the stop ${stop.id}, "${stop.reason}", allowed by ${stop.allowed_by ?? "no one"} (${stop.allowed_id ?? "no decision"}):\n${section.join("\n")}`);
    }
    for (const { stop_id } of waits) {
      assert.ok(section.some((l) => l.includes(stop_id) && l.includes(WAITED[name]!)), `${name}: no line with the stop ${stop_id} says it waited ${WAITED[name]!}:\n${section.join("\n")}`);
    }
  }
});

test("002.2 the facts flight retro sends the model for each outcome are the ones delivery_facts gives for it", async () => {
  const { run } = await factoryRetro(RETRO);
  assert.equal(run.requests.length, 1, show(run));
  const entries = entriesOf(run);
  assert.deepEqual(sorted(entries.map((e) => e.delivery)), sorted(COVERED));
  const { deliveries } = await factoryFacts(RETRO);
  for (const { delivery, facts } of entries) {
    const tools = deliveries.find((d) => d.delivery === delivery)!;
    assert.equal(tools.build_attempts.count, EXPECTED[delivery]!.runs.length, "fixture: the tool's own count");
    // The retro may give more than the tool, never less or other.
    const same = Object.fromEntries(Object.keys(tools).map((key) => [key, facts[key]]));
    assert.deepEqual(same, tools, delivery);
  }
});

test("002.2 on a factory log the retro's instructions name the factory's own events and values", async () => {
  const { run } = await factoryRetro(RETRO);
  assert.equal(run.requests.length, 1, show(run));
  const instructions = systemText(run.requests[0]!);
  const named = [
    ...["factory.agent.finished.v2", "factory.review.recorded.v2", "factory.task.stopped.v1", "factory.decision.made.v2"],
    ...["factory.outcome.status_changed.v1", "factory.friction.noted.v1"],
    ...["builder", "tester", "reviewer", "usage limit", "timed out", "changes_requested"],
    ...["rule stops", "build attempts", "repeated failure", "no change", "review findings", "review rounds"],
    ...["allowed", "ran role", "key decision", "owner", "chief"],
  ];
  assert.deepEqual(named.filter((text) => !instructions.includes(text)), [], "the instructions do not name these");
});

// ---------------------------------------------------------------------------------------------------------
// Criterion 4.

/** `flight retro` prints for `noise` among RETRO's events, and sends the model, what it does for RETRO alone. */
async function assertSameRetro(noise: readonly Event[]): Promise<void> {
  const without = await factoryRetro(RETRO, [], [RETRO_ON_FACTORY]);
  // First that it is a factory log's retro at all, or two wrong ones could be the same.
  assert.deepEqual(sorted(deliveriesOf(without.run)), sorted(COVERED));
  const mixed = await factoryRetro(inLogOrder([...RETRO, ...noise]), [], [RETRO_ON_FACTORY]);
  assert.equal(mixed.run.stdout, without.run.stdout);
  assert.deepEqual(dataOf(mixed.run), dataOf(without.run), "the data sent to the model");
}

test("002.4 flight retro gives a factory log with the types the factory no longer writes the same retro as one without them", async () => {
  await assertSameRetro(RETIRED_EVENTS);
});

test("002.4 flight retro gives a factory log with orc's events, acceptances and friction notes among them, the same retro as one without them", async () => {
  await assertSameRetro([...ORC_EVENTS, ...ORC_ACCEPTANCES, ORC_NOTE]);
});

test("002.4 on a log with one factory event, flight retro covers none of the changes accepted on orc's catalogue", async () => {
  const { run } = await factoryRetro([...COUNTED, FACTORY.find((e) => e.type === "factory.outcome.created.v1")!]);
  assert.deepEqual(changeHeadings(run.stdout), [], show(run));
  assert.equal(run.requests.length, 0, `no request should reach the model\n${show(run)}`);
});

// ---------------------------------------------------------------------------------------------------------
// Criterion 6.

test("002.6 flight retro gives two projects' outcomes of the same name a section each, holding none of the other's events", async () => {
  const { run } = await factoryRetro(RETRO);
  assert.deepEqual(sorted(deliveriesOf(run)), sorted(COVERED), show(run));
  for (const [name, other] of [
    [A, B],
    [B, A],
  ] as const) {
    const text = linesAbout(run, name).join("\n");
    const held = RETRO_EVENTS_OF[other]!.filter((e) => text.includes(e.id));
    assert.deepEqual(held, [], `the section of ${name} holds events of ${other}`);
  }
});

test("002.6 a cause that rests on two projects' outcomes of the same name repeats, by their events or their names, and one that rests on one of them does not", async () => {
  const { run } = await factoryRetro(RETRO, [], [RETRO_ON_FACTORY]);
  const causes = sectionOf(run, CAUSES);
  for (const { text, cites } of [SPANS_TWO, SPANS_NAMES]) {
    const [item] = itemsWith(causes, text);
    assert.ok(item !== undefined, `"${text}" should be printed\n${show(run)}`);
    for (const id of cites) assert.ok(item.includes(id), `"${text}" should cite ${id}: ${item}`);
  }
  assert.ok(!run.stdout.includes(SPANS_ONE.text), `"${SPANS_ONE.text}" rests on one delivery\n${show(run)}`);
  assert.equal(itemsWith(sectionOf(run, WENT_WELL), WENT_WELL_ITEM.text).length, 1, show(run));
});

// ---------------------------------------------------------------------------------------------------------
// Criterion 7.

const names = (...of: { name: string }[]): string[] => sorted(of.map((s) => s.name));
const { again, first, second, before, start, later } = SMALL;

test("002.7 flight retro covers the last 5 outcomes the Owner made Complete, each by the last time they did, and none the Chief made Complete or that is not Complete", async () => {
  const { run } = await factoryRetro(RANGE);
  assert.deepEqual(sorted(deliveriesOf(run)), names(second, before, start, later, again), show(run));
  assert.deepEqual(sorted(entriesOf(run).map((e) => e.delivery)), names(second, before, start, later, again), "the data sent to the model");
});

test("002.7 flight retro --since covers every outcome the Owner made Complete since the start of that day in UTC", async () => {
  const { run } = await factoryRetro(RANGE, ["--since", "2026-10-09"]);
  assert.deepEqual(sorted(deliveriesOf(run)), names(start, later, again), show(run));
  const all = await factoryRetro(RANGE, ["--since", "2026-10-01"]);
  assert.deepEqual(sorted(deliveriesOf(all.run)), names(again, first, second, before, start, later), `more than 5\n${show(all.run)}`);
});

test("002.7 flight retro --since covers the 20 most recent when the Owner made more than 20 outcomes Complete", async () => {
  const many = manyComplete(22);
  const { run } = await factoryRetro(many.events, ["--since", "2026-10-01"]);
  assert.deepEqual(sorted(deliveriesOf(run)), sorted(many.names.slice(2)), show(run));
});

test("002.7 the data flight retro sends the model holds every event of each outcome covered, all its tasks' among them, and no other outcome's", async () => {
  const { run } = await factoryRetro(RETRO);
  const entries = entriesOf(run);
  assert.deepEqual(sorted(entries.map((e) => e.delivery)), sorted(COVERED), `${NOT_COVERED} was made Complete by the Chief alone`);
  for (const { delivery, events } of entries) {
    assert.deepEqual(sorted(events.map((e) => e.id)), sorted(RETRO_EVENTS_OF[delivery]!.map((e) => e.id)), delivery);
    assert.deepEqual([...new Set(events.map((e) => e.delivery))], [delivery], `${delivery}: its events' delivery`);
  }
});

test("002.7 with one outcome the Owner made Complete, flight retro prints its section, says there is not enough data yet and asks the model nothing", async () => {
  const { run } = await factoryRetro(FACTORY);
  assert.deepEqual(deliveriesOf(run), [A], show(run));
  assert.ok(lines(run.stdout).some((l) => l.startsWith("not enough data yet: ")), show(run));
  assert.ok(!sections(run.stdout).some((s) => s.heading === CAUSES), show(run));
  assert.equal(run.requests.length, 0, `no request should reach the model\n${show(run)}`);
});

test("002.7 flight retro prints the factory's friction notes by their title, and sends them to the model, with paths and addresses replaced", async () => {
  const { run } = await factoryRetro(inLogOrder([...RETRO, PRIVATE_NOTE]));
  const plain = lines(run.stdout).map((l) => l.replace(/\\(?=[^\w\s])/g, ""));
  const notes = (dataOf(run) as { friction_notes?: { id: string; data: { title?: unknown } }[] }).friction_notes ?? [];
  for (const [id, title] of [
    [PRIVATE_NOTE.id, FILTERED_TITLE],
    [PLAIN_NOTE.id, String(PLAIN_NOTE.data.title)],
  ] as const) {
    assert.equal(plain.filter((l) => l.includes(id) && l.includes(title)).length, 1, `one line should hold the note ${id} and "${title}"\n${show(run)}`);
    assert.deepEqual(notes.filter((n) => n.id === id).map((n) => n.data.title), [title], `the note ${id} in the data sent to the model`);
  }
  for (const text of ["/Users/", "~/", "a.b@example.com"]) {
    assert.ok(!run.stdout.includes(text), `stdout holds ${text}\n${show(run)}`);
    assert.ok(!run.requests[0]!.body.includes(text), `the request to the model holds ${text}`);
  }
});
