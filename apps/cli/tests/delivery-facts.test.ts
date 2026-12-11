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
});
