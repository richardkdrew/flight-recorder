// `flight ask` on the factory's own log (ADR 0013): which catalogue the log chooses, how a delivery is named, and what
// odd events do to the tools' results. The acceptance tests of outcome 002 hold the ordinary cases.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import * as z from "zod";

import {
  ask,
  ASK_FACTORY_PROMPT_URL,
  ASK_PROMPT_URL,
  DELIVERY_FACTS_BYTE_CAP,
  SUGGESTED_QUESTIONS,
} from "@flight/core";

import type { DataSetEvent } from "../src/seed.ts";
import { openLog } from "../src/sqlite-log.ts";
import { event, flight, hex32, makeLog } from "./harness.ts";
import { finalReply, toolResults, toolUse } from "./replay.ts";

const PROMPT = readFileSync(ASK_FACTORY_PROMPT_URL, "utf8");
const NOTHING = finalReply({ kind: "not_enough_data", needs: "a test" });
const SHOP = "/Users/someone/Work/alpha-shop";

/** An event of alpha-shop's 001-x on 2026-12-01 at `HH:MM`, about task 7 unless `fields` say otherwise. */
const at = (
  id: string,
  time: string,
  type: string,
  data: Record<string, unknown> = {},
  fields: Partial<DataSetEvent> = {},
): DataSetEvent =>
  event(id, {
    time: `2026-12-01T${time}:00+00:00`,
    type: `factory.${type}`,
    project: SHOP,
    change: "7",
    delivery: "001-x",
    source: "/factory",
    data,
    ...fields,
  });
const run = (id: string, time: string, change = "7"): DataSetEvent =>
  at(
    id,
    time,
    "agent.finished.v2",
    { role: "builder", outcome: "succeeded" },
    { change },
  );
const stop = (id: string, time: string, change = "7"): DataSetEvent =>
  at(
    id,
    time,
    "task.stopped.v1",
    { reason: "review rounds", whose: "owner", count: 3 },
    { change },
  );
const decision = (
  id: string,
  time: string,
  decided: string,
  change: string | null = "7",
): DataSetEvent =>
  at(
    id,
    time,
    "decision.made.v2",
    { decision: decided, by: "owner" },
    { change },
  );

/** One tool call's result on a log of `events`, parsed. */
async function call(
  events: readonly DataSetEvent[],
  name: string,
  input: Record<string, unknown> = {},
): Promise<{ value: unknown; text: string }> {
  const ran = await flight(
    ["ask", "a test question", "--log", makeLog(events)],
    [toolUse(name, input), NOTHING],
  );
  const second = ran.sent[1];
  const result = second && toolResults(second)[0];
  if (!result) throw new Error(`no tool result was sent\n${ran.stderr}`);
  expect(result.isError, result.text).toBe(false);
  return { value: JSON.parse(result.text), text: result.text };
}

const Wait = z.object({
  task: z.string().nullable(),
  minutes: z.number(),
  waited: z.string(),
  step: z.string(),
  stop_id: z.string(),
  answer: z.string(),
  answer_id: z.string(),
});

const Facts = z.object({
  totals: z.looseObject({ deliveries: z.number(), stops: z.number() }),
  most_build_attempts: z
    .strictObject({
      count: z.number(),
      tasks: z.array(
        z.strictObject({ delivery: z.string(), task: z.string().nullable() }),
      ),
      tasks_left_out: z.number(),
    })
    .nullable(),
  longest_wait: Wait.extend({ delivery: z.string() }).nullable(),
  stop_reasons: z.array(z.record(z.string(), z.unknown())),
  stop_kinds: z.array(z.strictObject({ kind: z.string(), stops: z.number() })),
  deliveries: z.array(
    z.looseObject({
      delivery: z.string(),
      tasks: z.array(z.string()),
      build_attempts: z.object({
        count: z.number(),
        runs: z.array(
          z.looseObject({
            id: z.string(),
            events: z.array(z.object({ id: z.string(), what: z.string() })),
          }),
        ),
      }),
      stops: z.array(z.looseObject({ allowed_id: z.string().nullable() })),
      waits: z.array(Wait),
    }),
  ),
  left_out: z.number(),
  truncated: z.boolean(),
});

const factsOf = async (
  events: readonly DataSetEvent[],
): Promise<z.infer<typeof Facts>> =>
  Facts.parse((await call(events, "delivery_facts")).value);

describe("the catalogue the log chooses", () => {
  const systemOn = async (events: readonly DataSetEvent[]): Promise<unknown> =>
    (await flight(["ask", "q", "--log", makeLog(events)], [NOTHING])).sent[0]
      ?.body["system"];

  test("one event of the factory's, even of a type it no longer writes, gives the factory's instructions", async () => {
    expect(await systemOn([event("a1"), run("a2", "09:00")])).toBe(PROMPT);
    expect(
      await systemOn([event("a1"), at("a2", "09:00", "rule.stopped.v1")]),
    ).toBe(PROMPT);
  });

  test("no event, or a type that only begins with the word factory, gives orc's", async () => {
    const orcs = readFileSync(ASK_PROMPT_URL, "utf8");
    expect(await systemOn([])).toBe(orcs);
    expect(await systemOn([event("a1", { type: "factoryx.a.b.v1" })])).toBe(
      orcs,
    );
  });

  test("ask() with no instructions for the factory's log refuses one before any request", async () => {
    const opened = openLog(makeLog([run("a1", "09:00")]));
    if (!opened.ok) throw new Error("the test log does not open");
    let requests = 0;
    try {
      await expect(
        ask("q", {
          log: opened.value.reader,
          model: () => {
            requests += 1;
            throw new Error("no request is expected");
          },
          prompt: "orc's",
          clock: () => 0,
        }),
      ).rejects.toThrow("factoryPrompt");
      expect(requests).toBe(0);
    } finally {
      opened.value.close();
    }
  });

  test("only the catalogues name an event type", () => {
    const core = new URL("../../../packages/core/src/", import.meta.url);
    const naming = readdirSync(core).filter((name) =>
      /\b(?:orc|factory)\.[a-z_]+\.[a-z_]+\.v\d/.test(
        readFileSync(new URL(name, core), "utf8"),
      ),
    );
    expect(naming).toEqual(["factory-catalogue.ts", "orc-catalogue.ts"]);
  });
});

describe("a delivery's name", () => {
  test("holds the project's last segment, however the folder is written; an event with no project, or an eval's, has none", async () => {
    const projects = [
      SHOP,
      `${SHOP}//`,
      "alpha-shop",
      "/Users/someone/Zoë/größe-app",
      "eval:builder",
      null,
    ];
    const { value } = await call(
      projects.map((project, i) =>
        at(`a${String(i)}`, "09:00", "outcome.created.v1", {}, { project }),
      ),
      "find_events",
    );
    const { events } = z
      .object({
        events: z.array(z.object({ delivery: z.string().nullable() })),
      })
      .parse(value);
    expect(events.map((e) => e.delivery)).toEqual([
      "alpha-shop/001-x",
      "alpha-shop/001-x",
      "alpha-shop/001-x",
      "größe-app/001-x",
      null,
      null,
    ]);
  });

  test("list_deliveries gives its tasks by issue number, each once", async () => {
    const { value } = await call(
      [run("a1", "09:00", "12"), run("a2", "09:10", "7"), run("a3", "09:20")],
      "list_deliveries",
    );
    expect(value).toMatchObject({
      deliveries: [{ id: "alpha-shop/001-x", tasks: ["7", "12"] }],
    });
  });
});

describe("delivery_facts", () => {
  test("keeps the attempts of tasks built at the same time apart", async () => {
    const { deliveries, most_build_attempts } = await factsOf([
      run("a1", "09:00", "7"),
      run("a2", "09:10", "8"),
      stop("a3", "09:20", "7"),
      stop("a4", "09:30", "8"),
      run("a5", "09:40", "8"),
      decision("a6", "09:50", "allowed", "7"),
      decision("a7", "09:55", "key decision", null),
    ]);
    const runs = deliveries[0]?.build_attempts.runs ?? [];
    expect(runs.map((r) => [r.id, r.events])).toEqual([
      [
        hex32("a1"),
        [
          { id: hex32("a3"), what: "stopped: review rounds" },
          { id: hex32("a6"), what: "owner: allowed" },
        ],
      ],
      [hex32("a2"), [{ id: hex32("a4"), what: "stopped: review rounds" }]],
      [hex32("a5"), []],
    ]);
    expect(most_build_attempts).toEqual({
      count: 2,
      tasks: [{ delivery: "alpha-shop/001-x", task: "8" }],
      tasks_left_out: 0,
    });
  });

  test("a wait ends at the Owner's next decision on the same task, whatever it is, and a stop with none has no wait", async () => {
    const { deliveries, longest_wait } = await factsOf([
      stop("a1", "09:00", "7"),
      stop("a2", "09:05", "8"),
      decision("a3", "09:30", "allowed", "9"),
      decision("a4", "10:15", "ran role", "7"),
    ]);
    const wait = {
      task: "7",
      minutes: 75,
      waited: "1 h 15 min",
      step: "review rounds",
      stop_id: hex32("a1"),
      answer: "ran role",
      answer_id: hex32("a4"),
    };
    expect(deliveries[0]?.waits).toEqual([wait]);
    expect(longest_wait).toEqual({ delivery: "alpha-shop/001-x", ...wait });
    expect(deliveries[0]?.stops.map((s) => s.allowed_id)).toEqual([null, null]);
  });

  test("adds the stops up by reason, with who allowed them, and by kind", async () => {
    const rules = (id: string, time: string, kinds: unknown): DataSetEvent =>
      at(id, time, "task.stopped.v1", {
        reason: "rule stops",
        kinds,
        whose: "chief",
      });
    const { stop_reasons, stop_kinds, totals } = await factsOf([
      rules("a1", "09:00", ["ci", "dependency"]),
      rules("a2", "09:10", ["dependency"]),
      decision("a3", "09:20", "allowed"),
      rules("a4", "09:30", "not a list"),
      stop("a5", "09:40"),
    ]);
    expect(totals.stops).toBe(4);
    expect(stop_reasons).toEqual([
      {
        reason: "rule stops",
        stops: 3,
        allowed_by_owner: 2,
        allowed_by_chief: 0,
        not_allowed: 1,
      },
      {
        reason: "review rounds",
        stops: 1,
        allowed_by_owner: 0,
        allowed_by_chief: 0,
        not_allowed: 1,
      },
    ]);
    expect(stop_kinds).toEqual([
      { kind: "dependency", stops: 2 },
      { kind: "ci", stops: 1 },
    ]);
  });

  test("stays under its cap on a log of many outcomes, its totals covering those it leaves out", async () => {
    const outcomes = 1500;
    const { value, text } = await call(
      Array.from({ length: outcomes }, (_, i) => {
        const n = i.toString(16).padStart(4, "0");
        const fields = { delivery: `${n}-${"long-name-".repeat(5)}` };
        return [
          { ...run(`a${n}`, "09:00"), ...fields },
          { ...stop(`b${n}`, "09:10"), ...fields },
        ];
      }).flat(),
      "delivery_facts",
    );
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(
      DELIVERY_FACTS_BYTE_CAP,
    );
    const facts = Facts.parse(value);
    expect(facts.truncated).toBe(true);
    expect(facts.deliveries.length).toBeGreaterThan(0);
    expect(facts.deliveries.length + facts.left_out).toBe(outcomes);
    expect(facts.totals).toMatchObject({
      deliveries: outcomes,
      stops: outcomes,
    });
    expect(facts.most_build_attempts?.tasks).toHaveLength(20);
    expect(facts.most_build_attempts?.tasks_left_out).toBe(outcomes - 20);
  });
});

describe("the instructions for the factory's log", () => {
  test("say how to answer each suggested question, word for word", () => {
    for (const question of SUGGESTED_QUESTIONS) {
      expect(PROMPT).toContain(`"${question}"`);
    }
  });

  test("name the event types the tools read, and no other", async () => {
    const named = [
      ...new Set(PROMPT.match(/\bfactory\.[a-z_]+\.[a-z_]+\.v\d+/g)),
    ].sort();
    const retired = "factory.agent.finished.v1";
    const { value } = await call(
      [...named, retired].map((type, i) =>
        event(`a${String(i).padStart(2, "0")}`, { type }),
      ),
      "describe_log",
    );
    const { types } = z
      .object({ types: z.array(z.object({ type: z.string() })) })
      .parse(value);
    expect(types.map((t) => t.type)).toEqual(named);
    const catalogue = readFileSync(
      new URL(
        "../../../packages/core/src/factory-catalogue.ts",
        import.meta.url,
      ),
      "utf8",
    );
    const read = catalogue.match(/"factory\.[a-z_]+\.[a-z_]+\.v\d+"/g) ?? [];
    expect(read.map((type) => type.slice(1, -1)).sort()).toEqual(named);
  });
});
