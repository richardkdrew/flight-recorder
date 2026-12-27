// Outcome 002 (docs/outcomes/002-flight-recorder-reads-the-factory-s-own-log.md), criterion 2, for `flight ask`: on a
// log of factory events, `delivery_facts` counts each outcome's build attempts from its builder runs, its reviews and
// their findings, its stops and who allowed them, and the decisions the Owner and the Chief took, each with the ids of
// the events it counts, and an answer can cite every one of them. (The retro's half of 002.2 is another task's.)

import { test } from "node:test";
import assert from "node:assert/strict";

import { FIVE_QUESTIONS } from "./fixtures/prepare.ts";
import { answer, notEnoughData, toolUse } from "./fixtures/replies.ts";
import { A, EXPECTED, EXPECTED_TOTALS, FACTORY, NAMES } from "./fixtures/factory.ts";
import { systemText } from "./counted-support.ts";
import { entryNamed, factoryFacts, QUESTION, sorted } from "./factory-log-support.ts";
import { retroSetup } from "./retro-support.ts";
import { flight, lines, show } from "./support.ts";

test("002.2 delivery_facts counts one build attempt per builder run, with its outcome and what set it back, stopped or decided it before the next", async () => {
  const facts = await factoryFacts(FACTORY);
  for (const name of NAMES) {
    const { count, runs } = entryNamed(facts, name).build_attempts;
    const expected = EXPECTED[name]!.runs;
    assert.equal(count, expected.length, `${name}: the number of build attempts`);
    assert.deepEqual(runs.map(({ id, outcome }) => ({ id, outcome })), expected.map(({ id, outcome }) => ({ id, outcome })), `${name}: the runs`);
    for (const [i, { holds, not }] of expected.entries()) {
      const ids = runs[i]!.events.map((e) => e.id);
      assert.deepEqual(ids.filter((id) => holds.includes(id)), holds, `${name}: what happened to attempt ${String(i + 1)}, in order`);
      assert.deepEqual(ids.filter((id) => not.includes(id)), [], `${name}: attempt ${String(i + 1)} holds events that did not set it back, stop it or decide it`);
    }
  }
});

test("002.2 delivery_facts gives each delivery's review rounds sent back and passed, with their blocking, should_fix and observation findings", async () => {
  const facts = await factoryFacts(FACTORY);
  for (const name of NAMES) {
    const { sent_back, passed, blocking, should_fix, observation, rounds } = entryNamed(facts, name).reviews;
    assert.deepEqual(
      {
        sent_back,
        passed,
        blocking,
        should_fix,
        observation,
        rounds: rounds.map((r) => ({ id: r.id, verdict: r.verdict, blocking: r.blocking, should_fix: r.should_fix, observation: r.observation })),
      },
      EXPECTED[name]!.reviews,
      name,
    );
  }
});

test("002.2 delivery_facts gives each stop's reason, kinds and whose it is, and who allowed it: the next allowed decision on the same task", async () => {
  const facts = await factoryFacts(FACTORY);
  for (const name of NAMES) {
    assert.deepEqual(
      entryNamed(facts, name).stops.map((s) => ({
        id: s.id,
        reason: s.reason,
        kinds: s.kinds ?? [],
        whose: s.whose,
        allowed_by: s.allowed_by,
        allowed_id: s.allowed_id,
      })),
      EXPECTED[name]!.stops,
      name,
    );
  }
});

test("002.2 delivery_facts counts the Owner's decisions and the Chief's apart, with their ids", async () => {
  const facts = await factoryFacts(FACTORY);
  for (const name of NAMES) {
    const { owner, chief } = entryNamed(facts, name).decisions;
    const expected = EXPECTED[name]!.decisions;
    assert.deepEqual({ count: owner.count, ids: sorted(owner.ids) }, { count: expected.owner.length, ids: sorted(expected.owner) }, `${name}: the Owner's`);
    assert.deepEqual({ count: chief.count, ids: sorted(chief.ids) }, { count: expected.chief.length, ids: sorted(expected.chief) }, `${name}: the Chief's`);
  }
});

test("002.2 delivery_facts times each wait on the Owner, from a stop that is the Owner's to decide to the Owner's next decision", async () => {
  const facts = await factoryFacts(FACTORY);
  for (const name of NAMES) {
    assert.deepEqual(
      entryNamed(facts, name).waits.map(({ minutes, stop_id, answer_id }) => ({ minutes, stop_id, answer_id })),
      EXPECTED[name]!.waits,
      name,
    );
  }
});

test("002.2 delivery_facts gives each delivery's project and its tasks by issue number, and totals over every delivery", async () => {
  const facts = await factoryFacts(FACTORY);
  for (const name of NAMES) {
    const entry = entryNamed(facts, name);
    assert.equal(entry.project, EXPECTED[name]!.project, `${name}: its project`);
    assert.deepEqual(sorted(entry.tasks), EXPECTED[name]!.tasks, `${name}: its tasks`);
  }
  const totals = Object.fromEntries(Object.keys(EXPECTED_TOTALS).map((key) => [key, (facts.totals as Record<string, unknown>)[key]]));
  assert.deepEqual(totals, EXPECTED_TOTALS);
});

test("002.2 an answer that cites every event delivery_facts counts is printed with its citations", async () => {
  const cites = [
    ...new Set(
      NAMES.flatMap((name) => {
        const e = EXPECTED[name]!;
        return [
          ...e.runs.flatMap((r) => [r.id, ...r.holds]),
          ...e.reviews.rounds.map((r) => r.id),
          ...e.stops.flatMap((s) => (s.allowed_id === null ? [s.id] : [s.id, s.allowed_id])),
          ...e.decisions.owner,
          ...e.decisions.chief,
        ];
      }),
    ),
  ];
  const { log, env } = retroSetup(FACTORY);
  const text = `002.2-SHOWN: ${A} took 6 build attempts.`;
  const run = await flight(["ask", QUESTION, "--log", log], { env, replies: [toolUse("delivery_facts", {}), answer(text, cites)] });
  assert.equal(run.code, 0, show(run));
  assert.ok(lines(run.stdout).includes(text), `the answer is not printed\n${show(run)}`);
  assert.ok(lines(run.stdout).includes(`cited: ${cites.join(", ")}`), `the cited line is not printed\n${show(run)}`);
});

test("002.2 on a factory log the instructions name the factory's own events and values, and quote each suggested question", async () => {
  const { log, env } = retroSetup(FACTORY);
  const run = await flight(["ask", QUESTION, "--log", log], { env, replies: [notEnoughData("anything")] });
  assert.equal(run.code, 0, show(run));
  const instructions = systemText(run.requests[0]!);
  const named = [
    // The events that are counted.
    "factory.agent.finished.v2",
    "factory.review.recorded.v2",
    "factory.task.stopped.v1",
    "factory.decision.made.v2",
    // Their values, from docs/events.md.
    ...["builder", "tester", "reviewer", "usage limit", "timed out", "changes_requested"],
    ...["rule stops", "build attempts", "repeated failure", "no change", "review findings", "review rounds"],
    ...["allowed", "ran role", "key decision", "owner", "chief"],
    "delivery_facts",
    ...FIVE_QUESTIONS.map((q) => `"${q}"`),
  ];
  assert.deepEqual(named.filter((text) => !instructions.includes(text)), [], "the instructions do not name these");
});
