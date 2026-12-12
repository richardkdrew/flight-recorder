// What the site's Worker passes the core (ADR 0012): the model, a spending ledger asked before each request and told
// each reply's cost, and a retro's progress. The CLI passes none of them, which the recordings and the CLI's own
// tests cover.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

import {
  ask,
  ASK_PROMPT_URL,
  costUsd,
  LONG_CONTEXT_FACTOR,
  LONG_CONTEXT_TOKENS,
  MODEL,
  PRICES,
  propose,
  PROPOSE_PROMPT_URL,
  retro,
  RETRO_PROMPT_URL,
  retroWithData,
  type ModelRequest,
  type ModelRunner,
  type RetroProgress,
  type Spending,
} from "@flight/core";

import type { DataSetEvent } from "../src/seed.ts";
import { openLog } from "../src/sqlite-log.ts";
import { event, hex32, makeLog } from "./harness.ts";
import { answerCall, finalReply, toolUse } from "./replay.ts";

const HAIKU = "claude-haiku-5-5";
const ASK_PROMPT = readFileSync(ASK_PROMPT_URL, "utf8");
const RETRO_PROMPT = readFileSync(RETRO_PROMPT_URL, "utf8");
const PROPOSE_PROMPT = readFileSync(PROPOSE_PROMPT_URL, "utf8");

const A = hex32("da");
const B = hex32("db");
const EA1 = hex32("ea01");
const EB1 = hex32("eb01");

/** Two accepted changes, so a retro makes its call. */
const EVENTS: DataSetEvent[] = [
  event("ea01", {
    time: "2026-11-01T09:00:00+00:00",
    type: "orc.command.finished.v1",
    change: "first-change",
    delivery: A,
    data: { command: "build", seconds: 60, outcome: "stopped" },
  }),
  event("ea02", {
    time: "2026-11-01T20:00:00+00:00",
    type: "orc.owner.decided.v1",
    change: "first-change",
    delivery: A,
    data: { decision: "accepted", version: "1" },
  }),
  event("eb01", {
    time: "2026-11-02T09:00:00+00:00",
    type: "orc.command.finished.v1",
    change: "second-change",
    delivery: B,
    data: { command: "build", seconds: 60, outcome: "stopped" },
  }),
  event("eb02", {
    time: "2026-11-02T21:00:00+00:00",
    type: "orc.owner.decided.v1",
    change: "second-change",
    delivery: B,
    data: { decision: "accepted", version: "1" },
  }),
];

const RETRO = finalReply({
  kind: "retro",
  causes: [{ text: "builds stopped", cites: [A, EA1, EB1] }],
  went_well: [{ text: "both accepted", cites: [B] }],
});
const WITHHELD = finalReply({
  kind: "retro",
  causes: [{ text: "builds stopped", cites: [EA1, hex32("ff")] }],
  went_well: [],
});
const PROPOSAL = finalReply({
  kind: "proposal",
  title: "Tell the owner when a build stops",
  problem: "Stopped builds waited.",
  change: "Notify the owner when a build stops.",
  cites: [A, EA1],
});

/** One thing that happened, in order. */
type Entry =
  | { readonly kind: "request"; readonly model: string }
  | { readonly kind: "closed" }
  | { readonly kind: "allow"; readonly allowed: boolean }
  | { readonly kind: "spend"; readonly usd: number }
  | { readonly kind: "progress"; readonly step: RetroProgress };

/**
 * A fake runner over `replies`, one per request, noting each request as it is sent (when the next reply is asked
 * for) and when the runner is closed; each call of the runner takes the next replies, as the SDK's runner would.
 */
function fake(replies: readonly Record<string, unknown>[]) {
  const timeline: Entry[] = [];
  let next = 0;
  const model: ModelRunner = (request: ModelRequest) =>
    (async function* () {
      try {
        for (;;) {
          const reply = replies[next++];
          if (reply === undefined) return;
          timeline.push({ kind: "request", model: request.model });
          await Promise.resolve();
          yield reply;
        }
      } finally {
        timeline.push({ kind: "closed" });
      }
    })();
  const spending = (allowFirst = Infinity): Spending => {
    let asked = 0;
    return {
      allow: () => {
        asked += 1;
        const allowed = asked <= allowFirst;
        timeline.push({ kind: "allow", allowed });
        return Promise.resolve(allowed);
      },
      spend: (usd) => {
        timeline.push({ kind: "spend", usd });
        return Promise.resolve();
      },
    };
  };
  const onProgress = (step: RetroProgress) => {
    timeline.push({ kind: "progress", step });
  };
  return { timeline, model, spending, onProgress };
}

const kinds = (timeline: readonly Entry[]) =>
  timeline.map((e) =>
    e.kind === "allow"
      ? `allow ${String(e.allowed)}`
      : e.kind === "progress"
        ? `progress ${e.step.kind}${e.step.kind === "request" ? ` ${e.step.purpose}` : ""}`
        : e.kind,
  );

function reader() {
  const opened = openLog(makeLog(EVENTS));
  if (!opened.ok) throw new Error("could not open the test log");
  return opened.value;
}

/** A reply with `usage` in place of the default. */
const withUsage = (
  reply: Record<string, unknown>,
  usage: Record<string, number>,
): Record<string, unknown> => ({ ...reply, usage });

describe("costUsd", () => {
  test("prices claude-haiku-5-5 per million tokens: 1,000 input and 200 output tokens cost 0.0002", () => {
    expect(
      costUsd(HAIKU, { input_tokens: 1000, output_tokens: 200 }),
    ).toBeCloseTo(0.0002, 12);
  });

  test("counts cache writes and reads at their own prices, and missing counts as none", () => {
    const usage = {
      input_tokens: 1000,
      output_tokens: 0,
      cache_creation_input_tokens: 1000,
      cache_read_input_tokens: 1000,
    };
    expect(costUsd(HAIKU, usage)).toBeCloseTo(
      (1000 * 0.1 + 1000 * 0.125 + 1000 * 0.01) / 1e6,
      12,
    );
    expect(
      costUsd(HAIKU, {
        input_tokens: 0,
        output_tokens: 0,
        cache_creation_input_tokens: null,
        cache_read_input_tokens: null,
      }),
    ).toBe(0);
  });

  test("charges five times every price once the three input counts pass 100,000, and not at 100,000", () => {
    const at = {
      input_tokens: LONG_CONTEXT_TOKENS - 2,
      output_tokens: 10,
      cache_creation_input_tokens: 1,
      cache_read_input_tokens: 1,
    };
    const past = { ...at, cache_read_input_tokens: 2 };
    const base = (u: typeof at) =>
      (u.input_tokens * 0.1 +
        u.cache_creation_input_tokens * 0.125 +
        u.cache_read_input_tokens * 0.01 +
        u.output_tokens * 0.5) /
      1e6;
    expect(LONG_CONTEXT_FACTOR).toBe(5);
    expect(costUsd(HAIKU, at)).toBeCloseTo(base(at), 12);
    expect(costUsd(HAIKU, past)).toBeCloseTo(base(past) * 5, 12);
  });

  test("prices only claude-haiku-5-5, and refuses any other model by name", () => {
    expect(Object.keys(PRICES)).toEqual([HAIKU]);
    for (const model of [MODEL, "toString", "__proto__"]) {
      expect(() =>
        costUsd(model, { input_tokens: 1, output_tokens: 1 }),
      ).toThrow(model);
    }
  });
});

describe("ask() with a model and a spending ledger", () => {
  const replies = () => [
    toolUse("describe_log", {}),
    toolUse("describe_log", {}),
    answerCall({ kind: "not_enough_data", needs: "more" }),
  ];

  test("names its modelId in every request and its record", async () => {
    const log = reader();
    const h = fake(replies());
    const result = await ask("q", {
      log: log.reader,
      model: h.model,
      prompt: ASK_PROMPT,
      clock: () => 0,
      modelId: HAIKU,
    });
    log.close();
    expect(result.ok && result.value.record.model).toBe(HAIKU);
    expect(h.timeline.filter((e) => e.kind === "request")).toEqual(
      replies().map(() => ({ kind: "request", model: HAIKU })),
    );
  });

  test("asks before each request, spends each reply's cost before the next ask, and closes the runner when refused", async () => {
    const log = reader();
    const h = fake([
      withUsage(toolUse("describe_log", {}), {
        input_tokens: 1000,
        output_tokens: 200,
      }),
      ...replies(),
    ]);
    const result = await ask("q", {
      log: log.reader,
      model: h.model,
      prompt: ASK_PROMPT,
      clock: () => 0,
      modelId: HAIKU,
      spending: h.spending(1),
    });
    log.close();
    expect(kinds(h.timeline)).toEqual([
      "allow true",
      "request",
      "spend",
      "allow false",
      "closed",
    ]);
    expect(h.timeline[2]).toEqual({ kind: "spend", usd: 0.0002 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("budget_spent");
    expect(result.error.record).toMatchObject({
      model: HAIKU,
      calls: 1,
      outcome: "budget_spent",
    });
  });

  test("never asks after the last request", async () => {
    const log = reader();
    const h = fake(replies());
    const result = await ask("q", {
      log: log.reader,
      model: h.model,
      prompt: ASK_PROMPT,
      clock: () => 0,
      modelId: HAIKU,
      spending: h.spending(),
    });
    log.close();
    expect(result.ok).toBe(true);
    expect(kinds(h.timeline)).toEqual([
      ...["allow true", "request", "spend"],
      ...["allow true", "request", "spend"],
      ...["allow true", "request", "spend"],
      "closed",
    ]);
  });

  test("rejects with the ledger's own error, which is not the model's", async () => {
    const log = reader();
    const h = fake(replies());
    const broken = new Error("the ledger is down");
    await expect(
      ask("q", {
        log: log.reader,
        model: h.model,
        prompt: ASK_PROMPT,
        clock: () => 0,
        modelId: HAIKU,
        spending: {
          allow: () => Promise.reject(broken),
          spend: () => Promise.resolve(),
        },
      }),
    ).rejects.toBe(broken);
    log.close();
  });

  test("refuses a model it cannot price, before any request, only when spending is capped", async () => {
    const log = reader();
    const h = fake(replies());
    await expect(
      ask("q", {
        log: log.reader,
        model: h.model,
        prompt: ASK_PROMPT,
        clock: () => 0,
        spending: h.spending(),
      }),
    ).rejects.toThrow(MODEL);
    expect(h.timeline).toEqual([]);
    const free = await ask("q", {
      log: log.reader,
      model: h.model,
      prompt: ASK_PROMPT,
      clock: () => 0,
    });
    log.close();
    expect(free.ok).toBe(true);
  });
});

describe("retro() and propose() with a model, a ledger and progress", () => {
  test("a retro reports its facts, then each request just before it is sent", async () => {
    const log = reader();
    const h = fake([WITHHELD, RETRO]);
    const result = await retro({
      log: log.reader,
      model: h.model,
      prompt: RETRO_PROMPT,
      clock: () => 0,
      onProgress: h.onProgress,
    });
    log.close();
    expect(kinds(h.timeline)).toEqual([
      "progress facts",
      "progress request retro",
      "request",
      "closed",
      "progress request retro_retry",
      "request",
      "closed",
    ]);
    const facts = h.timeline[0];
    expect(facts?.kind === "progress" && facts.step.kind === "facts").toBe(
      true,
    );
    if (facts?.kind !== "progress" || facts.step.kind !== "facts") return;
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // The very object the result carries.
    expect(facts.step.facts.changes).toBe(result.value.changes);
  });

  test("a retry the ledger refuses is budget_spent with no record, after the first attempt's record", async () => {
    const log = reader();
    const h = fake([WITHHELD, RETRO]);
    const run = await retroWithData({
      log: log.reader,
      model: h.model,
      prompt: RETRO_PROMPT,
      clock: () => 0,
      modelId: HAIKU,
      spending: h.spending(1),
      onProgress: h.onProgress,
    });
    log.close();
    expect(kinds(h.timeline)).toEqual([
      "progress facts",
      "allow true",
      "progress request retro",
      "request",
      "closed",
      "spend",
      "allow false",
    ]);
    expect(run.result.ok).toBe(false);
    if (run.result.ok) return;
    expect(run.result.error.kind).toBe("budget_spent");
    expect(run.result.error.record).toBeNull();
    expect(run.result.error.changes).toHaveLength(2);
    expect(run.firstAttempt).toMatchObject({
      model: HAIKU,
      outcome: "withheld",
    });
  });

  test("a proposal reports the retro, then its request, and names its modelId in its record and drafted line", async () => {
    const log = reader();
    const h = fake([RETRO, PROPOSAL]);
    const result = await propose({
      log: log.reader,
      model: h.model,
      prompt: RETRO_PROMPT,
      proposePrompt: PROPOSE_PROMPT,
      clock: () => 0,
      modelId: HAIKU,
      spending: h.spending(),
      onProgress: h.onProgress,
    });
    log.close();
    expect(kinds(h.timeline)).toEqual([
      "progress facts",
      "allow true",
      "progress request retro",
      "request",
      "closed",
      "spend",
      "progress retro",
      "allow true",
      "progress request proposal",
      "request",
      "closed",
      "spend",
    ]);
    const step = h.timeline[6];
    expect(step?.kind === "progress" && step.step).toEqual({
      kind: "retro",
      result: result.retro,
    });
    expect(h.timeline.filter((e) => e.kind === "request")).toEqual([
      { kind: "request", model: HAIKU },
      { kind: "request", model: HAIKU },
    ]);
    const proposal = result.proposal;
    expect(proposal?.ok).toBe(true);
    if (!proposal?.ok || proposal.value.kind !== "proposal") return;
    expect(proposal.value.record.model).toBe(HAIKU);
    expect(proposal.value.proposal.drafted.model).toBe(HAIKU);
  });

  test("a proposal the ledger refuses is budget_spent, with a record of no call, and the retro unchanged", async () => {
    const log = reader();
    const h = fake([RETRO, PROPOSAL]);
    const result = await propose({
      log: log.reader,
      model: h.model,
      prompt: RETRO_PROMPT,
      proposePrompt: PROPOSE_PROMPT,
      clock: () => 0,
      modelId: HAIKU,
      spending: h.spending(1),
    });
    log.close();
    expect(result.retro.ok && result.retro.value.kind).toBe("retro");
    expect(result.proposal?.ok).toBe(false);
    if (result.proposal?.ok !== false) return;
    expect(result.proposal.error).toMatchObject({
      kind: "budget_spent",
      record: { model: HAIKU, calls: 0, outcome: "budget_spent" },
    });
    expect(h.timeline.filter((e) => e.kind === "request")).toHaveLength(1);
  });
});
