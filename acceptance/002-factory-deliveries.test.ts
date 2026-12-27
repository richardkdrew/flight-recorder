// Outcome 002, criterion 6, for `flight ask`: on a factory log a delivery is one project's outcome, named
// `<project>/<outcome>`, so two projects' outcomes of the same name are two deliveries in every tool's result, and an
// answer may cite that name. An eval's events belong to no delivery.

import { test } from "node:test";
import assert from "node:assert/strict";

import { A, B, BETA_PATH, C, EVAL_EVENTS, EVENTS_OF, FACTORY, FACTORY_PATH, NAMES, RECORDER_PATH, SAME_OUTCOME } from "./fixtures/factory.ts";
import { answer, toolUse } from "./fixtures/replies.ts";
import { callTools, factoryFacts, parsed, QUESTION, sorted } from "./factory-log-support.ts";
import { retroSetup } from "./retro-support.ts";
import { flight, lines, show } from "./support.ts";

type Listed = { deliveries: { id: string; project: string }[] };
type Found = { events: { id: string; delivery: string | null }[] };

const idsOf = (name: string): string[] => sorted(EVENTS_OF[name]!.map((e) => e.id));

test("002.6 list_deliveries, delivery_facts and describe_log hold two projects' outcomes of the same name as two deliveries, named <project>/<outcome>", async () => {
  const { results } = await callTools(FACTORY, [
    ["list_deliveries", {}],
    ["delivery_facts", {}],
    ["describe_log", {}],
  ]);
  const listed = parsed<Listed>(results[0]!).deliveries;
  assert.deepEqual(sorted(listed.map((d) => d.id)), sorted(NAMES), "list_deliveries");
  assert.equal(listed.find((d) => d.id === A)?.project, "flight-recorder");
  assert.equal(listed.find((d) => d.id === B)?.project, "beta-site");
  const facts = parsed<{ deliveries: { delivery: string }[] }>(results[1]!).deliveries;
  assert.deepEqual(sorted(facts.map((d) => d.delivery)), sorted(NAMES), "delivery_facts");
  assert.equal(parsed<{ deliveries: number }>(results[2]!).deliveries, NAMES.length, "describe_log's number of deliveries");
});

test("002.6 read_delivery and find_events take a delivery's name and return that project's events only, each under that name", async () => {
  // C's name is longer than 64 characters.
  for (const name of [A, B, C]) {
    const { results } = await callTools(FACTORY, [
      ["read_delivery", { delivery: name }],
      ["find_events", { delivery: name }],
    ]);
    for (const [i, tool] of ["read_delivery", "find_events"].entries()) {
      const { events } = parsed<Found>(results[i]!);
      assert.deepEqual(sorted(events.map((e) => e.id)), idsOf(name), `${tool} ${name}`);
      assert.deepEqual([...new Set(events.map((e) => e.delivery))], [name], `${tool} ${name}: the events' delivery`);
    }
  }
});

test("002.6 delivery_facts takes a delivery's name, or a project, and gives only that project's outcomes", async () => {
  for (const name of [A, B, C]) {
    const facts = await factoryFacts(FACTORY, { delivery: name });
    assert.deepEqual(facts.deliveries.map((d) => d.delivery), [name]);
    assert.equal(facts.totals.deliveries, 1);
  }
  const ofProject = await factoryFacts(FACTORY, { project: "beta-site" });
  assert.deepEqual(ofProject.deliveries.map((d) => d.delivery), [B]);
});

test("002.6 an answer citing deliveries by <project>/<outcome> is printed, whichever tool returned the name", async () => {
  const { log, env } = retroSetup(FACTORY);
  const calls = [
    toolUse("list_deliveries", {}),
    toolUse("delivery_facts", {}),
    toolUse("read_delivery", { delivery: A }),
    toolUse("find_events", { delivery: A }),
  ];
  for (const [i, call] of calls.entries()) {
    const text = `002.6-SHOWN: ${A} is one delivery.`;
    // Beside an event's id where the tool returns them.
    const cites = i < 2 ? [A, B, C] : [A, EVENTS_OF[A]![0]!.id];
    const run = await flight(["ask", QUESTION, "--log", log], { env, replies: [call, answer(text, cites)] });
    assert.equal(run.code, 0, show(run));
    assert.ok(lines(run.stdout).includes(text), `the answer is not printed\n${show(run)}`);
    assert.ok(lines(run.stdout).includes(`cited: ${cites.join(", ")}`), `the cited line is not printed\n${show(run)}`);
  }
});

test("002.6 an answer is withheld when it cites the other project's outcome of the same name, which no tool returned, or a name in no log", async () => {
  const { log, env } = retroSetup(FACTORY);
  const ask = (cites: string[]) =>
    flight(["ask", QUESTION, "--log", log], { env, replies: [toolUse("read_delivery", { delivery: A }), answer("002.6-ANSWER", cites)] });
  const good = await ask([A]);
  assert.equal(good.code, 0, `the delivery it read can be cited\n${show(good)}`);
  for (const bad of [B, `gamma-app/${SAME_OUTCOME}`]) {
    const run = await ask([A, bad]);
    assert.equal(run.code, 1, `an answer citing ${bad}\n${show(run)}`);
    assert.ok(!run.stdout.includes("002.6-ANSWER"), `the answer is printed\n${show(run)}`);
  }
});

test("002.6 events whose project starts eval: belong to no delivery", async () => {
  const { results } = await callTools(FACTORY, [
    ["list_deliveries", {}],
    ["delivery_facts", {}],
    ["read_delivery", { delivery: A }],
    ["find_events", { project: "eval:builder" }],
  ]);
  assert.deepEqual(sorted(parsed<Listed>(results[0]!).deliveries.map((d) => d.id)), sorted(NAMES), "list_deliveries");
  for (const { id } of EVAL_EVENTS) {
    assert.ok(!results[1]!.includes(id), `delivery_facts holds the eval's event ${id}`);
    assert.ok(!results[2]!.includes(id), `read_delivery holds the eval's event ${id}`);
  }
  const { events } = parsed<Found>(results[3]!);
  assert.deepEqual(sorted(events.map((e) => e.id)), sorted(EVAL_EVENTS.map((e) => e.id)), "find_events by the eval's project");
  assert.deepEqual([...new Set(events.map((e) => e.delivery))], [null], "the eval events' delivery");
});

test("002.6 a delivery's name holds only the last segment of its project's folder: no request holds the folder's path", async () => {
  const { run, results } = await callTools(FACTORY, [
    ["list_deliveries", {}],
    ["read_delivery", { delivery: A }],
    ["find_events", {}],
    ["delivery_facts", {}],
  ]);
  assert.ok(results.every((text) => text.includes(A)), "every result names the delivery");
  for (const request of run.requests) {
    for (const path of [RECORDER_PATH, BETA_PATH, FACTORY_PATH, "/Users/someone"]) {
      assert.ok(!request.body.includes(path), `a request to the model holds ${path}`);
    }
  }
});
