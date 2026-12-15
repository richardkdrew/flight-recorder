// AC97's runs: each recorded case of apps/cli/tests/recordings/ through ask(), retro() and propose() from
// @flight/core, with none of the new deps, keeping every request it sends and the result it returns.
// acceptance/fixtures/recorded-before-escalation-totals.json holds what these runs gave before the escalation-totals
// change, as AC110 compares them.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { join } from "node:path";

import * as core from "../packages/core/src/index.ts";
import { anthropicRunner } from "../apps/cli/src/model.ts";
import { loadDataSet, seed, type DataSetEvent } from "../apps/cli/src/seed.ts";
import { openLog } from "../apps/cli/src/sqlite-log.ts";
import { loadRecordings, replay, type Recording } from "../apps/cli/tests/replay.ts";
import { ASK_PROMPT, PROPOSE_PROMPT, RETRO_PROMPT, plain } from "./live-support.ts";
import { API_KEY, tempDir } from "./support.ts";

/** One call of the core on a recorded case: what it sent, in order, and what it returned. */
export interface RecordedRun {
  readonly call: "ask" | "retro" | "propose";
  /** Each request body with its keys sorted, so only what is sent counts, not the order it is written in. */
  readonly requests: readonly unknown[];
  readonly result: unknown;
}

/** `value` with every object's keys sorted. */
export function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, sorted((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}

export function sha256Of(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function readerOf(events: readonly DataSetEvent[]) {
  const path = join(tempDir(), "events.db");
  const written = seed(path, events);
  assert.ok(written.ok, `the case's log could not be written: ${JSON.stringify(written)}`);
  const opened = openLog(path);
  assert.ok(opened.ok, `the case's log could not be opened: ${JSON.stringify(opened)}`);
  return opened.value;
}

/** Runs `call` on `recording`'s log with a replay of its responses, and keeps what was sent. */
async function runOne(recording: Recording, call: RecordedRun["call"]): Promise<RecordedRun> {
  const log = readerOf(recording.command === "ask" ? loadDataSet() : (recording.events ?? []));
  const served = replay(recording.responses);
  const base = {
    log: log.reader,
    model: anthropicRunner(API_KEY, served.fetch as typeof globalThis.fetch),
    clock: () => 0,
    ...(recording.limits ? { limits: recording.limits } : {}),
  };
  try {
    let result: unknown;
    if (call === "ask") result = await core.ask(recording.question ?? "", { ...base, prompt: ASK_PROMPT } as never);
    else if (call === "retro") result = await core.retro({ ...base, prompt: RETRO_PROMPT } as never);
    else result = await core.propose({ ...base, prompt: RETRO_PROMPT, proposePrompt: PROPOSE_PROMPT } as never);
    return { call, requests: served.sent.map((s) => sorted(s.body)), result: sorted(plain(result)) };
  } finally {
    log.close();
  }
}

/** Every recorded case, by file name, run through ask() (an ask case) or retro() and propose() (a retro case). */
export async function runRecordings(): Promise<Record<string, RecordedRun[]>> {
  const out: Record<string, RecordedRun[]> = {};
  for (const { name, recording } of loadRecordings()) {
    const calls: RecordedRun["call"][] = recording.command === "ask" ? ["ask"] : ["retro", "propose"];
    out[name] = [];
    for (const call of calls) out[name].push(await runOne(recording, call));
  }
  return out;
}
