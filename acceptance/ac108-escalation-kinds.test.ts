// AC108: on the log of AC60, and on the log of AC61 whose result is truncated, `delivery_facts` with {} holds
// `escalation_kinds`: one item for each escalation kind in the deliveries asked for, with its `kind`, `escalations`
// (how many `orc.run.escalated.v1` events of that kind there are, never the sum of their `count`s) and `ids` (those
// events' ids, oldest first), most escalations first and a tie by kind in alphabetical order, an empty list when
// there is none; with `project` it covers only that project's deliveries; and an answer citing every one of those
// ids is printed, not withheld.

import { test } from "node:test";
import assert from "node:assert/strict";

import { ALPHA_PATH, BETA_PATH, COUNTED, GAMMA_PATH, LARGE, TIE } from "./fixtures/counted.ts";
import type { Event } from "./fixtures/events.ts";
import { answer, toolUse } from "./fixtures/replies.ts";
import { factsFor, lastSegment, QUESTION } from "./counted-support.ts";
import { expectedKinds, kindsOf } from "./escalation-totals-support.ts";
import { flight, lines, show } from "./support.ts";

const escalationsOf = (events: readonly Event[], kind: string): Event[] =>
  events.filter((e) => e.type === "orc.run.escalated.v1" && e.data.kind === kind);

const idsOf = (events: readonly Event[], kind: string): string[] => escalationsOf(events, kind).map((e) => e.id);

const inProject = (path: string): Event[] => COUNTED.filter((e) => e.project === path);

test("AC108 on the log of AC60, escalation_kinds holds each kind with how many escalations it had and their ids, oldest first, most first and a tie A to Z", async () => {
  const { facts } = await factsFor(COUNTED);
  // rules 4; build attempts and review rounds 2 each, a tie; frozen tests 1.
  assert.deepEqual(kindsOf(facts), [
    { kind: "rules", escalations: 4, ids: idsOf(COUNTED, "rules") },
    { kind: "build attempts", escalations: 2, ids: idsOf(COUNTED, "build attempts") },
    { kind: "review rounds", escalations: 2, ids: idsOf(COUNTED, "review rounds") },
    { kind: "frozen tests", escalations: 1, ids: idsOf(COUNTED, "frozen tests") },
  ]);
  assert.deepEqual(kindsOf(facts), expectedKinds(COUNTED));
});

test("AC108 escalations is how many escalation events of the kind there are, never the sum of their counts", async () => {
  const { facts } = await factsFor(COUNTED);
  for (const kind of ["review rounds", "build attempts"]) {
    const sumOfCounts = escalationsOf(COUNTED, kind).reduce((n, e) => n + Number(e.data.count), 0);
    assert.ok(sumOfCounts > 2, `fixture: the ${kind} escalations' counts add up to ${String(sumOfCounts)}`);
    const item = kindsOf(facts).find((k) => k.kind === kind);
    assert.ok(item, `escalation_kinds has no ${kind}`);
    assert.equal(item.escalations, 2, `${kind}: ${String(item.escalations)}, where the log has 2 escalations whose counts add up to ${String(sumOfCounts)}`);
  }
});

test("AC108 on the log of AC61, whose result is truncated, escalation_kinds still covers every delivery", async () => {
  const { facts } = await factsFor(LARGE);
  assert.equal(facts.truncated, true, "the result of the log of AC61 should be truncated");
  const ids = idsOf(LARGE, "review rounds");
  assert.equal(ids.length, 160, "fixture: one review rounds escalation in each of 160 deliveries");
  // Each has count 3, so a sum of counts would say 480.
  assert.deepEqual(kindsOf(facts), [{ kind: "review rounds", escalations: 160, ids }]);
});

test("AC108 escalation_kinds is an empty list when the deliveries asked for have no escalation", async () => {
  assert.ok(!TIE.events.some((e) => e.type === "orc.run.escalated.v1"), "fixture: a log with no escalation");
  const { facts } = await factsFor(TIE.events);
  assert.deepEqual(kindsOf(facts), []);
});

for (const path of [BETA_PATH, ALPHA_PATH, GAMMA_PATH]) {
  test(`AC108 with project ${lastSegment(path)}, escalation_kinds covers only that project's deliveries`, async () => {
    const { facts } = await factsFor(COUNTED, { project: lastSegment(path) });
    assert.deepEqual(kindsOf(facts), expectedKinds(inProject(path)));
  });
}

test("AC108 with a project, the kinds and their order are that project's alone", async () => {
  // Beta: rules 3, review rounds 1. Alpha: build attempts and review rounds 1 each, a tie, A to Z.
  // Gamma: build attempts, frozen tests and rules 1 each, A to Z.
  const kinds = async (path: string): Promise<[string, number][]> =>
    kindsOf((await factsFor(COUNTED, { project: lastSegment(path) })).facts).map((k) => [k.kind, k.escalations]);
  assert.deepEqual(await kinds(BETA_PATH), [["rules", 3], ["review rounds", 1]]);
  assert.deepEqual(await kinds(ALPHA_PATH), [["build attempts", 1], ["review rounds", 1]]);
  assert.deepEqual(await kinds(GAMMA_PATH), [["build attempts", 1], ["frozen tests", 1], ["rules", 1]]);
});

for (const [name, events] of [["AC60", COUNTED], ["AC61", LARGE]] as const) {
  test(`AC108 on the log of ${name}, an answer citing every id in escalation_kinds is printed, not withheld`, async () => {
    const { facts, log, env } = await factsFor(events);
    const ids = kindsOf(facts).flatMap((k) => k.ids);
    assert.deepEqual(new Set(ids), new Set(expectedKinds(events).flatMap((k) => k.ids)), "escalation_kinds does not hold every escalation's id");
    const text = `AC108-SHOWN: what the factory escalated for on the log of ${name}.`;
    const run = await flight(["ask", QUESTION, "--log", log], { env, replies: [toolUse("delivery_facts", {}), answer(text, ids)] });
    assert.equal(run.code, 0, show(run));
    assert.ok(run.stdout.includes(text), `the answer is not printed\n${show(run)}`);
    assert.ok(lines(run.stdout).includes(`cited: ${ids.join(", ")}`), `the cited line is not printed\n${show(run)}`);
  });
}
