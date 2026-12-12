// Helpers for the live-questions acceptance tests (docs/specs/live-questions.md): running ask(), retro() and
// propose() from @flight/core with the CLI's anthropicRunner() over the replay `fetch` of apps/cli/tests/replay.ts,
// and recording, in one timeline, every request sent, every call of a fake spending ledger and every progress step.

import assert from "node:assert/strict";
import { after } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as core from "../packages/core/src/index.ts";
import { anthropicRunner } from "../apps/cli/src/model.ts";
import { openLog } from "../apps/cli/src/sqlite-log.ts";
import { replay as cliReplay } from "../apps/cli/tests/replay.ts";
import type { Event } from "./fixtures/events.ts";
import type { Reply } from "./fixtures/replies.ts";
import { API_KEY, makeLog, tempDir } from "./support.ts";

export { core };

export const HAIKU = "claude-haiku-5-5";
export const SONNET = "claude-sonnet-5-5";
export const QUESTION = "Which delivery took longest?";

export const ASK_PROMPT = readFileSync(core.ASK_PROMPT_URL, "utf8");
export const RETRO_PROMPT = readFileSync(core.RETRO_PROMPT_URL, "utf8");
export const PROPOSE_PROMPT = readFileSync(core.PROPOSE_PROMPT_URL, "utf8");

/** One thing that happened, in order: a request reached the model, the ledger was asked or told, a progress step. */
export type Entry =
  | { readonly kind: "request"; readonly body: Record<string, unknown> }
  | { readonly kind: "allow"; readonly allowed: boolean }
  | { readonly kind: "spend"; readonly usd: unknown }
  | { readonly kind: "progress"; readonly step: unknown };

const opened: { close(): void }[] = [];
after(() => {
  for (const log of opened) log.close();
});

/** A log of `events` in a folder of its own, opened as the CLI opens it, as the core's LogReader. */
export function readerOf(events: readonly Event[]): unknown {
  const path = makeLog(join(tempDir(), "events.db"), events);
  const result = openLog(path);
  assert.ok(result.ok, `the test log could not be opened: ${JSON.stringify(result)}`);
  opened.push(result.value);
  return result.value.reader;
}

export interface Harness {
  readonly timeline: Entry[];
  /** Every request body sent to the model, in order. */
  readonly requests: Record<string, unknown>[];
  /** The CLI's tool runner over the replay of `replies`, which notes each request in the timeline. */
  readonly model: unknown;
  /** A fake ledger: allow() resolves true for the first `allowFirst` calls and false after; both calls are noted. */
  spending(allowFirst?: number): { allow(): Promise<boolean>; spend(usd: number): Promise<void> };
  /** An onProgress that notes each step. */
  readonly onProgress: (step: unknown) => void;
}

/** A model that serves `replies` in order, and a timeline the fakes write to. */
export function harness(replies: readonly Reply[]): Harness {
  const timeline: Entry[] = [];
  const bodies = replies.map((r) => {
    if (r.kind !== "body") throw new Error("live-support: only reply bodies are served");
    return r.body;
  });
  const served = cliReplay(bodies);
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    if (new URL(url).pathname.endsWith("/v1/messages")) {
      const raw = typeof init?.body === "string" ? init.body : "";
      timeline.push({ kind: "request", body: JSON.parse(raw) as Record<string, unknown> });
    }
    return served.fetch(input, init);
  };
  return {
    timeline,
    get requests() {
      return timeline.flatMap((e) => (e.kind === "request" ? [e.body] : []));
    },
    model: anthropicRunner(API_KEY, fetch as typeof globalThis.fetch),
    spending(allowFirst = Infinity) {
      let asked = 0;
      return {
        allow: async () => {
          asked += 1;
          const allowed = asked <= allowFirst;
          timeline.push({ kind: "allow", allowed });
          return allowed;
        },
        spend: async (usd: number) => {
          timeline.push({ kind: "spend", usd });
        },
      };
    },
    onProgress: (step: unknown) => {
      timeline.push({ kind: "progress", step: structuredClone(step) });
    },
  };
}

/** The deps of ask(): the log, the model and the prompt, a clock that never moves, and `extra`. */
export function askDeps(log: unknown, h: Harness, extra: Record<string, unknown> = {}): never {
  return { log, model: h.model, prompt: ASK_PROMPT, clock: () => 0, ...extra } as never;
}

/** The deps of retro(). */
export function retroDeps(log: unknown, h: Harness, extra: Record<string, unknown> = {}): never {
  return { log, model: h.model, prompt: RETRO_PROMPT, clock: () => 0, ...extra } as never;
}

/** The deps of propose(). */
export function proposeDeps(log: unknown, h: Harness, extra: Record<string, unknown> = {}): never {
  return { log, model: h.model, prompt: RETRO_PROMPT, proposePrompt: PROPOSE_PROMPT, clock: () => 0, ...extra } as never;
}

/** A value as JSON would carry it, so results compare without functions or undefined fields. */
export function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** The record of a result, on whichever side it is. */
export function recordOf(result: unknown): Record<string, unknown> | null {
  const r = result as { ok: boolean; value?: { record?: unknown }; error?: { record?: unknown } };
  const record = r.ok ? r.value?.record : r.error?.record;
  return (record ?? null) as Record<string, unknown> | null;
}

/** The kind of a result, on whichever side it is. */
export function kindOf(result: unknown): string {
  const r = result as { ok: boolean; value?: { kind?: unknown }; error?: { kind?: unknown } };
  return String(r.ok ? r.value?.kind : r.error?.kind);
}

/** A retro result's facts: since, changes, leftOut and otherNotes. */
export function factsOf(result: unknown): Record<string, unknown> {
  const r = result as { ok: boolean; value?: Record<string, unknown>; error?: Record<string, unknown> };
  const side = (r.ok ? r.value : r.error) ?? {};
  return { since: side.since, changes: side.changes, leftOut: side.leftOut, otherNotes: side.otherNotes };
}

/** The timeline in short, for assertion messages. */
export function showTimeline(timeline: readonly Entry[]): string {
  return timeline
    .map((e) => {
      switch (e.kind) {
        case "request":
          return `request (model ${String(e.body.model)})`;
        case "allow":
          return `allow() -> ${String(e.allowed)}`;
        case "spend":
          return `spend(${String(e.usd)})`;
        case "progress": {
          const s = e.step as { kind?: unknown; purpose?: unknown };
          return `onProgress(${String(s?.kind)}${s?.purpose === undefined ? "" : ` ${String(s.purpose)}`})`;
        }
      }
    })
    .join("\n");
}

/** `reply` with its usage replaced. */
export function withUsage(reply: Reply, usage: Usage): Reply {
  if (reply.kind !== "body") throw new Error("withUsage takes a reply body");
  return { kind: "body", body: { ...reply.body, usage: { ...usage } } };
}

export type Usage = {
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_creation_input_tokens: number;
  readonly cache_read_input_tokens: number;
};

/** The usage of a reply body. */
export function usageOf(reply: Reply): Usage {
  if (reply.kind !== "body") throw new Error("usageOf takes a reply body");
  return reply.body.usage as Usage;
}

/** Each run's allow() is called once before each request and never after the last one. */
export function assertAllowBeforeEachRequest(timeline: readonly Entry[], what: string): void {
  let allowsSince = 0;
  let requests = 0;
  for (const e of timeline) {
    if (e.kind === "allow") allowsSince += 1;
    if (e.kind === "request") {
      requests += 1;
      assert.equal(allowsSince, 1, `${what}: allow() should be called exactly once before request ${String(requests)}\n${showTimeline(timeline)}`);
      allowsSince = 0;
    }
  }
  assert.ok(requests > 0, `${what}: no request was sent\n${showTimeline(timeline)}`);
  assert.equal(allowsSince, 0, `${what}: allow() was called after the last request\n${showTimeline(timeline)}`);
}
