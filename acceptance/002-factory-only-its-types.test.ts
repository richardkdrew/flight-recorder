// Outcome 002, criterion 4, for `flight ask`: in a log that holds factory events, the events the factory's catalogue no
// longer writes, and orc's events, are left out of everything the tools return, so such a log gives the same results
// as one without them.

import { test } from "node:test";
import assert from "node:assert/strict";

import { COUNTED } from "./fixtures/counted.ts";
import type { Event } from "./fixtures/events.ts";
import { A, B, EXPECTED_TOTALS, FACTORY, FACTORY_WITH_NOISE, NAMES, ORC_EVENTS, RETIRED_EVENTS } from "./fixtures/factory.ts";
import { callTools, factoryFacts, parsed, sorted, type Call } from "./factory-log-support.ts";

const CALLS: readonly Call[] = [
  ["delivery_facts", {}],
  ["delivery_facts", { delivery: A }],
  ["list_deliveries", {}],
  ["read_delivery", { delivery: A }],
  ["find_events", {}],
  ["find_events", { delivery: A }],
  ["describe_log", {}],
];

/** Every tool gives `events` with `noise` among them the results it gives `events` alone. */
async function assertSameResults(noise: readonly Event[]): Promise<void> {
  const ids = new Set(noise.map((e) => e.id));
  const mixed = FACTORY_WITH_NOISE.filter((e) => ids.has(e.id) || FACTORY.includes(e));
  assert.equal(mixed.length, FACTORY.length + noise.length, "fixture: the mixed log holds every event");
  const without = await callTools(FACTORY, CALLS);
  // First that the results are a factory log's at all, or two wrong results could be the same.
  assert.deepEqual(parsed<{ totals: { deliveries: number } }>(without.results[0]!).totals.deliveries, EXPECTED_TOTALS.deliveries);
  const withNoise = await callTools(mixed, CALLS);
  for (const [i, [tool, input]] of CALLS.entries()) {
    assert.equal(withNoise.results[i], without.results[i], `${tool} ${JSON.stringify(input)} gives another result`);
  }
}

test("002.4 every tool gives a factory log with the types the factory no longer writes the same results as one without them", async () => {
  await assertSameResults(RETIRED_EVENTS);
});

test("002.4 every tool gives a factory log with orc's events the same results as one without them", async () => {
  await assertSameResults(ORC_EVENTS);
});

test("002.4 find_events returns no event of a type the factory no longer writes, nor of orc's, when asked for one by its type", async () => {
  const types = ["factory.agent.finished.v1", "factory.decision.made.v1", "factory.rule.stopped.v1", "orc.agent.finished.v1", "orc.run.escalated.v1"];
  const { results } = await callTools(FACTORY_WITH_NOISE, types.map((type): Call => ["find_events", { type }]));
  for (const [i, type] of types.entries()) {
    assert.deepEqual(parsed<{ events: unknown[] }>(results[i]!).events, [], type);
  }
});

test("002.4 one factory event among orc's is enough for orc's deliveries to be left out", async () => {
  const one = FACTORY.filter((e) => e.type === "factory.outcome.created.v1" && e.project?.endsWith("/beta-site"));
  assert.equal(one.length, 1, "fixture: one outcome created in beta-site");
  const facts = await factoryFacts([...COUNTED, ...one]);
  assert.deepEqual(facts.deliveries.map((d) => d.delivery), [B]);
  assert.equal(facts.totals.build_attempts, 0);
});

test("002.4 a log whose only factory events are of types no longer written has no delivery, whatever orc's events it holds", async () => {
  const facts = await factoryFacts([...COUNTED, ...RETIRED_EVENTS]);
  assert.deepEqual(facts.deliveries, []);
  assert.equal(facts.totals.deliveries, 0);
});

test("002.4 with both kinds of event mixed in, delivery_facts still counts only the factory's four deliveries", async () => {
  const facts = await factoryFacts(FACTORY_WITH_NOISE);
  assert.deepEqual(sorted(facts.deliveries.map((d) => d.delivery)), sorted(NAMES));
  assert.equal(facts.totals.build_attempts, EXPECTED_TOTALS.build_attempts);
  assert.equal(facts.totals.stops, EXPECTED_TOTALS.stops);
});
