// `delivery_facts`, as the model sees it: what counts as a wait, what an odd event does to the facts, its input,
// and its cap. The acceptance tests hold the ordinary cases.

import { describe, expect, test } from "vitest";
import * as z from "zod";

import { DELIVERY_FACTS_BYTE_CAP } from "@flight/core";

import type { DataSetEvent } from "../src/seed.ts";
import { event, flight, hex32, makeLog } from "./harness.ts";
import { finalReply, toolResults, toolUse } from "./replay.ts";

const D1 = hex32("d1");
const NOTHING = finalReply({ kind: "not_enough_data", needs: "a test" });

const Facts = z.object({
  totals: z.record(z.string(), z.number()),
  most_build_attempts: z
    .object({ count: z.number(), deliveries: z.array(z.string()) })
    .nullable(),
  longest_wait: z.looseObject({ minutes: z.number() }).nullable(),
  escalation_kinds: z.array(
    z.object({
      kind: z.string(),
      escalations: z.number(),
      ids: z.array(z.string()),
    }),
  ),
  escalation_answers: z.strictObject({
    answered: z.number(),
    unanswered: z.number(),
    answers: z.array(
      z.strictObject({ answer: z.string(), escalations: z.number() }),
    ),
  }),
  deliveries: z.array(
    z.object({
      delivery: z.string(),
      change: z.string().nullable(),
      project: z.string().nullable(),
      build_attempts: z.object({
        count: z.number(),
        runs: z.array(
          z.object({
            id: z.string(),
            outcome: z.string(),
            events: z.array(z.object({ id: z.string(), what: z.string() })),
          }),
        ),
      }),
      code_reviews: z.looseObject({ sent_back: z.number() }),
      owner_sent_back: z.object({
        count: z.number(),
        ids: z.array(z.string()),
      }),
      escalations: z.array(
        z.looseObject({ count: z.number().nullable(), kind: z.string() }),
      ),
      waits: z.array(
        z.object({
          minutes: z.number(),
          waited: z.string(),
          step: z.string(),
          stop_id: z.string(),
          answer: z.string(),
          answer_id: z.string(),
        }),
      ),
    }),
  ),
  left_out: z.number(),
  truncated: z.boolean(),
});

async function call(
  log: string,
  input: Record<string, unknown> = {},
): Promise<{ text: string; isError: boolean }> {
  const run = await flight(
    ["ask", "a test question", "--log", log],
    [toolUse("delivery_facts", input), NOTHING],
  );
  const second = run.sent[1];
  const result = second && toolResults(second)[0];
  if (!result) throw new Error(`no tool result was sent\n${run.stderr}`);
  return result;
}

async function factsOf(
  events: readonly DataSetEvent[],
  input: Record<string, unknown> = {},
): Promise<z.infer<typeof Facts>> {
  const result = await call(makeLog(events), input);
  expect(result.isError, result.text).toBe(false);
  return Facts.parse(JSON.parse(result.text));
}

/** An event of delivery D1 at a time of 2026-11-01, `HH:MM`. */
const at = (
  id: string,
  time: string,
  type: string,
  data: Record<string, unknown>,
): DataSetEvent =>
  event(id, {
    time: `2026-11-01T${time}:00+00:00`,
    type: `orc.${type}.v1`,
    change: "a-change",
    delivery: D1,
    data,
  });
const run = (id: string, time: string): DataSetEvent =>
  at(id, time, "agent.finished", { agent: "engineering", outcome: "failed" });

describe("waits", () => {
  test("a verdict right after a decision adds no wait, even when the last command is not the stop the decision answered", async () => {
    const { deliveries } = await factsOf([
      at("a1", "09:00", "run.escalated", { kind: "rules", count: 1 }),
      at("a2", "09:10", "command.finished", {
        command: "run",
        outcome: "stopped",
      }),
      at("a3", "10:00", "owner.decided", { decision: "sent back" }),
      at("a4", "10:00", "owner.judged", { verdict: "problems" }),
    ]);
    expect(deliveries[0]?.waits).toEqual([
      {
        minutes: 60,
        waited: "1 h 0 min",
        step: "rules",
        stop_id: hex32("a1"),
        answer: "sent back",
        answer_id: hex32("a3"),
      },
    ]);
  });

  test("two decisions with no stop between them are two waits, from the same command", async () => {
    const { deliveries } = await factsOf([
      at("a1", "09:00", "command.finished", {
        command: "spec-new",
        outcome: "succeeded",
      }),
      at("a2", "09:10", "owner.decided", { decision: "answered" }),
      at("a3", "09:30", "owner.decided", { decision: "approved" }),
    ]);
    expect(deliveries[0]?.waits.map((w) => [w.waited, w.answer])).toEqual([
      ["30 min", "approved"],
      ["10 min", "answered"],
    ]);
  });

  test("a verdict after merged, which is no answer, is a wait", async () => {
    const { deliveries } = await factsOf([
      at("a1", "09:00", "command.finished", {
        command: "run",
        outcome: "succeeded",
      }),
      at("a2", "09:10", "owner.decided", { decision: "merged" }),
      at("a3", "09:30", "owner.judged", { verdict: "works" }),
    ]);
    expect(deliveries[0]?.waits.map((w) => w.answer)).toEqual(["works"]);
  });
});

describe("odd events", () => {
  test("data that is not what orc writes is counted as little as it shows, and never fails the tool", async () => {
    const log = [
      { ...run("a1", "09:00"), data: { agent: "engineering" } },
      at("a2", "09:10", "review.recorded", { kind: "code", verdict: "maybe" }),
      at("a3", "09:20", "run.escalated", { count: "three" }),
      at("a4", "09:30", "checks.recorded", { passed: 20, failed: 0 }),
    ];
    const { deliveries } = await factsOf(log);
    expect(deliveries[0]?.build_attempts.runs).toEqual([
      {
        id: hex32("a1"),
        outcome: "(none)",
        events: [{ id: hex32("a3"), what: "escalated: (none)" }],
      },
    ]);
    expect(deliveries[0]?.escalations).toMatchObject([
      { kind: "(none)", count: null, answer: null, answer_id: null },
    ]);
  });

  test("events are taken by time, whatever order they were recorded in, and at one time in the order recorded", async () => {
    const { deliveries } = await factsOf([
      at("a3", "09:30", "owner.decided", { decision: "sent back" }),
      run("a1", "09:00"),
      at("a2", "09:00", "command.finished", {
        command: "run",
        outcome: "stopped",
      }),
    ]);
    expect(deliveries[0]?.build_attempts.runs[0]?.events).toEqual([
      { id: hex32("a2"), what: "stopped: run" },
      { id: hex32("a3"), what: "owner: sent back" },
    ]);
  });
});

describe("escalation_kinds", () => {
  const D2 = hex32("d2");
  const escalated = (
    id: string,
    time: string,
    kind: string,
    delivery: string = D1,
  ): DataSetEvent => ({
    ...at(id, time, "run.escalated", { kind, count: 3 }),
    delivery,
  });

  test("a kind's ids are oldest first across deliveries whose events interleave, not delivery by delivery", async () => {
    const { deliveries, escalation_kinds } = await factsOf([
      escalated("a1", "09:00", "rules"),
      escalated("a2", "09:10", "rules", D2),
      escalated("a3", "09:20", "rules"),
    ]);
    // D1 comes first, since its first event does, so its two escalations come before D2's in the entries.
    expect(deliveries.map((d) => d.delivery)).toEqual([D1, D2]);
    expect(escalation_kinds).toEqual([
      {
        kind: "rules",
        escalations: 3,
        ids: [hex32("a1"), hex32("a2"), hex32("a3")],
      },
    ]);
  });

  test("at one time the ids are in the order recorded, as the log orders them", async () => {
    const { escalation_kinds } = await factsOf([
      escalated("a2", "09:00", "rules", D2),
      escalated("a1", "09:00", "rules"),
    ]);
    expect(escalation_kinds[0]?.ids).toEqual([hex32("a2"), hex32("a1")]);
  });

  test("most escalations first, a tie by kind in code-point order, and escalations never sums the counts", async () => {
    const { escalation_kinds } = await factsOf([
      escalated("a1", "09:00", "review rounds"),
      escalated("a2", "09:10", "build attempts"),
      escalated("a3", "09:20", "Rules"),
      escalated("a4", "09:30", "review rounds"),
    ]);
    expect(escalation_kinds.map((k) => [k.kind, k.escalations])).toEqual([
      ["review rounds", 2],
      ["Rules", 1],
      ["build attempts", 1],
    ]);
  });

  test("an escalation with no kind is counted under (none), as its entry names it", async () => {
    const { escalation_kinds } = await factsOf([
      at("a1", "09:00", "run.escalated", { count: 1 }),
    ]);
    expect(escalation_kinds).toEqual([
      { kind: "(none)", escalations: 1, ids: [hex32("a1")] },
    ]);
  });
});

describe("escalation_answers", () => {
  const D2 = hex32("d2");
  const escalated = (
    id: string,
    time: string,
    delivery: string = D1,
  ): DataSetEvent => ({
    ...at(id, time, "run.escalated", { kind: "rules", count: 1 }),
    delivery,
  });
  const decided = (
    id: string,
    time: string,
    decision: string,
    delivery: string = D1,
  ): DataSetEvent => ({
    ...at(id, time, "owner.decided", { decision }),
    delivery,
  });

  test("two escalations before one answer count twice, and a later answer to the same escalation not at all", async () => {
    const { escalation_answers, totals } = await factsOf([
      escalated("a1", "09:00"),
      escalated("a2", "09:10"),
      decided("a3", "09:20", "allowed past review"),
      decided("a4", "09:30", "corrected tests"),
    ]);
    expect(escalation_answers).toEqual({
      answered: 2,
      unanswered: 0,
      answers: [{ answer: "allowed past review", escalations: 2 }],
    });
    expect(totals["escalations"]).toBe(2);
  });

  test("merged is no answer, a verdict after it is, and an escalation with none is unanswered", async () => {
    const { escalation_answers } = await factsOf([
      escalated("a1", "09:00"),
      decided("a2", "09:10", "merged"),
      at("a3", "09:20", "owner.judged", { verdict: "problems" }),
      escalated("a4", "09:30", D2),
      decided("a5", "09:40", "merged", D2),
    ]);
    expect(escalation_answers).toEqual({
      answered: 1,
      unanswered: 1,
      answers: [{ answer: "problems", escalations: 1 }],
    });
  });

  test("most escalations first, a tie by answer in code-point order, and each delivery's answers are its own", async () => {
    const { escalation_answers } = await factsOf([
      escalated("a1", "09:00"),
      escalated("a2", "09:05", D2),
      decided("a3", "09:10", "sent back", D2),
      decided("a4", "09:15", "allowed"),
      escalated("a5", "09:20"),
      decided("a6", "09:25", "Allowed"),
      escalated("a7", "09:30"),
      decided("a8", "09:35", "allowed"),
    ]);
    expect(escalation_answers.answers).toEqual([
      { answer: "allowed", escalations: 2 },
      { answer: "Allowed", escalations: 1 },
      { answer: "sent back", escalations: 1 },
    ]);
    expect(escalation_answers.answered).toBe(4);
  });

  test("with no escalation, nothing answered, nothing unanswered and no answer", async () => {
    const { escalation_answers } = await factsOf([
      run("a1", "09:00"),
      decided("a2", "09:10", "accepted"),
    ]);
    expect(escalation_answers).toEqual({
      answered: 0,
      unanswered: 0,
      answers: [],
    });
  });
});

describe("the input", () => {
  test("a delivery the log does not hold gives no entries and nulls, not an error", async () => {
    const facts = await factsOf([run("a1", "09:00")], {
      delivery: "f".repeat(32),
    });
    expect(facts).toMatchObject({
      totals: { deliveries: 0, build_attempts: 0 },
      most_build_attempts: null,
      longest_wait: null,
      deliveries: [],
      left_out: 0,
      truncated: false,
    });
  });

  test.each([
    { project: "/Users/someone/Work/alpha-shop" },
    { delivery: "" },
    { since: "2026-11-01" },
  ])("%j is refused", async (input) => {
    const result = await call(makeLog([run("a1", "09:00")]), input);
    expect(result.isError).toBe(true);
  });
});

describe("the cap", () => {
  // Each delivery's one run and the 60 decisions after it take about 5,000 bytes.
  const many = Array.from({ length: 30 }, (_, i) => {
    const prefix = String(i + 10);
    const own = { delivery: hex32(`d${prefix}`) };
    return [
      { ...run(`a${prefix}00`, `10:${prefix}`), ...own },
      ...Array.from({ length: 60 }, (_, n) => ({
        ...at(`b${prefix}${String(n + 10)}`, `11:${prefix}`, "owner.decided", {
          decision: "allowed",
        }),
        ...own,
      })),
    ];
  }).flat();

  test("the result holds whole deliveries within its own cap, and left_out is the rest", async () => {
    const { text } = await call(makeLog(many));
    const bytes = new TextEncoder().encode(text).length;
    expect(bytes).toBeLessThanOrEqual(DELIVERY_FACTS_BYTE_CAP);
    // One more delivery would not have fitted.
    expect(bytes).toBeGreaterThan(DELIVERY_FACTS_BYTE_CAP - 6_000);
    const facts = Facts.parse(JSON.parse(text));
    expect(facts.truncated).toBe(true);
    expect(facts.left_out).toBe(30 - facts.deliveries.length);
    expect(facts.totals["deliveries"]).toBe(30);
  });

  test("an answer citing an event of a delivery left out is withheld", async () => {
    const run = await flight(
      ["ask", "a test question", "--log", makeLog(many)],
      [
        toolUse("delivery_facts", {}),
        finalReply({
          kind: "answer",
          text: "NOT-SHOWN",
          cites: [hex32("b3910")],
        }),
      ],
    );
    expect(run.code).toBe(1);
    expect(run.stdout).not.toContain("NOT-SHOWN");
  });

  test("an escalation of a delivery left out is still in escalation_kinds, and an answer citing it is shown", async () => {
    const last = {
      ...at("e39", "12:39", "run.escalated", { kind: "rules", count: 2 }),
      delivery: hex32("d39"),
    };
    const log = makeLog([...many, last]);
    const facts = Facts.parse(JSON.parse((await call(log)).text));
    expect(facts.truncated).toBe(true);
    expect(facts.deliveries.map((d) => d.delivery)).not.toContain(hex32("d39"));
    expect(facts.escalation_kinds).toEqual([
      { kind: "rules", escalations: 1, ids: [hex32("e39")] },
    ]);
    const run = await flight(
      ["ask", "a test question", "--log", log],
      [
        toolUse("delivery_facts", {}),
        finalReply({ kind: "answer", text: "SHOWN", cites: [hex32("e39")] }),
      ],
    );
    expect(run.code, run.stderr).toBe(0);
    expect(run.stdout).toContain("SHOWN");
  });
});

describe("the cap, when the summary alone would pass it", () => {
  // 1,000 deliveries, each with one build attempt, so all tie in most_build_attempts, and one escalation, of two
  // kinds in turn: their 2,000 ids in the summary come to about 70,000 bytes. Each event has a minute of its own.
  const N = 1_000;
  const label = (letter: string, i: number): string =>
    `${letter}${i.toString(16).padStart(4, "0")}`;
  const minute = (n: number): string =>
    new Date(Date.UTC(2026, 10, 1) + n * 60_000)
      .toISOString()
      .replace(".000Z", "+00:00");
  const kindOf = (i: number): string =>
    i % 2 === 0 ? "rules" : "review rounds";
  /** The time of the escalation of delivery `i`. */
  const escalatedAt = (i: number): string => minute(2 * i + 1);
  const escalations = Array.from({ length: N }, (_, i) =>
    event(label("e", i), {
      time: escalatedAt(i),
      type: "orc.run.escalated.v1",
      change: "a-change",
      delivery: hex32(label("d", i)),
      data: { kind: kindOf(i), count: 3 },
    }),
  );
  const tied = escalations.flatMap((escalation, i) => [
    event(label("a", i), {
      time: minute(2 * i),
      type: "orc.agent.finished.v1",
      change: "a-change",
      delivery: hex32(label("d", i)),
      data: { agent: "engineering", outcome: "failed" },
    }),
    escalation,
  ]);
  const Paged = Facts.extend({
    escalation_kinds: z.array(
      z.strictObject({
        kind: z.string(),
        escalations: z.number(),
        ids: z.array(z.string()),
        ids_left_out: z.number().optional(),
      }),
    ),
    escalation_ids_left_out: z.strictObject({
      count: z.number(),
      find_events: z.strictObject({ type: z.string(), since: z.string() }),
    }),
  });
  const log = makeLog(tied);

  test("the result stays within the cap, keeps the oldest escalations' ids, and says where the rest are", async () => {
    const { text, isError } = await call(log);
    expect(isError, text).toBe(false);
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(
      DELIVERY_FACTS_BYTE_CAP,
    );
    const facts = Paged.parse(JSON.parse(text));
    expect(facts.most_build_attempts?.deliveries).toHaveLength(N);
    expect(facts.totals["escalations"]).toBe(N);
    const left = facts.escalation_ids_left_out.count;
    const kept = N - left;
    expect(left).toBeGreaterThan(0);
    expect(kept).toBeGreaterThan(0);
    // Each kind still has its whole number, and the ids of the oldest escalations, in the log's order.
    const shown = escalations.slice(0, kept);
    expect(facts.escalation_kinds).toEqual(
      ["review rounds", "rules"].map((kind) => {
        const ids = shown
          .filter((e) => e.data["kind"] === kind)
          .map((e) => e.id);
        return {
          kind,
          escalations: N / 2,
          ids,
          ids_left_out: N / 2 - ids.length,
        };
      }),
    );
    expect(facts.escalation_ids_left_out.find_events).toEqual({
      type: "orc.run.escalated.v1",
      since: escalatedAt(kept),
    });
    // The summary takes nearly the whole cap: one more id would not have fitted.
    expect(new TextEncoder().encode(text).length).toBeGreaterThan(
      DELIVERY_FACTS_BYTE_CAP - 100,
    );
    // escalation_answers is never cut, and the hint on the ids left out comes just after it.
    expect(facts.escalation_answers).toEqual({
      answered: 0,
      unanswered: N,
      answers: [],
    });
    const keys = Object.keys(
      z.record(z.string(), z.unknown()).parse(JSON.parse(text)),
    );
    expect(keys.slice(keys.indexOf("escalation_kinds"))).toEqual([
      "escalation_kinds",
      "escalation_answers",
      "escalation_ids_left_out",
      "deliveries",
      "left_out",
      "truncated",
    ]);
  });

  test("every escalation's id can be cited once find_events has paged through the ones left out, and not before", async () => {
    const facts = Paged.parse(JSON.parse((await call(log)).text));
    const kept = N - facts.escalation_ids_left_out.count;
    const ids = escalations.map((e) => e.id);
    // Pages of find_events' 100 rows, oldest first, each from the time of the last row of the one before, as the
    // model would page; the first from the time escalation_ids_left_out gives.
    const pages: Record<string, unknown>[] = [];
    for (let from = kept; ; from += 99) {
      pages.push(
        toolUse("find_events", {
          type: "orc.run.escalated.v1",
          since: escalatedAt(from),
        }),
      );
      if (from + 100 >= N) break;
    }
    // Within the 10 calls a question may make, with delivery_facts and the answer.
    expect(pages.length).toBeLessThanOrEqual(8);
    const cited = finalReply({ kind: "answer", text: "ALL-SHOWN", cites: ids });
    const paged = await flight(
      ["ask", "a test question", "--log", log],
      [toolUse("delivery_facts", {}), ...pages, cited],
    );
    expect(paged.code, paged.stderr).toBe(0);
    expect(paged.stdout).toContain("ALL-SHOWN");

    const unpaged = await flight(
      ["ask", "a test question", "--log", log],
      [toolUse("delivery_facts", {}), cited],
    );
    expect(unpaged.code).toBe(1);
    expect(unpaged.stdout).not.toContain("ALL-SHOWN");
  });

  test("with a project, find_events is asked for that project too", async () => {
    const { text } = await call(log, { project: "alpha-shop" });
    const facts = Paged.extend({
      escalation_ids_left_out: z.strictObject({
        count: z.number(),
        find_events: z.strictObject({
          type: z.string(),
          project: z.string(),
          since: z.string(),
        }),
      }),
    }).parse(JSON.parse(text));
    expect(facts.escalation_ids_left_out.find_events.project).toBe(
      "alpha-shop",
    );
  });

  test("a result with room for every id has no escalation_ids_left_out and no ids_left_out", async () => {
    const { text } = await call(makeLog(tied.slice(0, 200)));
    // Neither escalation_ids_left_out nor a kind's ids_left_out.
    expect(text).not.toContain("ids_left_out");
    const facts = Facts.parse(JSON.parse(text));
    expect(facts.escalation_kinds.flatMap((k) => k.ids)).toHaveLength(100);
  });
});
