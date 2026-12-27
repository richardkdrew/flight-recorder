// Helpers for outcome 002's criteria 9 and 10: the runs on fixtures/free-text.ts's logs, the events a request holds, and
// what the runs of criterion 10 sent and printed, as one SHA-256 per part of a run, so a failure names what changed.
// fixtures/free-text-before.json holds what they gave at 11672d3, before the retro filtered more than friction notes.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import type { Event } from "./fixtures/events.ts";
import { DECIDED, FREE_TEXT, MERGED, NOTED, ORC_DELIVERY, ORC_FREE_TEXT, ORC_PROPOSAL_REPLY, ORC_RETRO_REPLY } from "./fixtures/free-text.ts";
import { A } from "./fixtures/factory.ts";
import { answer, toolUse, type Reply } from "./fixtures/replies.ts";
import { flightWith, showP, type ProposeRun } from "./propose-support.ts";
import { body, retroData, retroSetup, userText } from "./retro-support.ts";
import { toolResultTexts, type Request } from "./support.ts";

/** `flight <argv>` on a new log of `events`; fails unless it exits 0 and sends one request per reply. */
export async function runOn(events: readonly Event[], argv: string[], replies: readonly Reply[]): Promise<ProposeRun> {
  const { log, env } = retroSetup(events);
  const run = await flightWith([...argv, "--log", log], { env, replies, answer: "y" });
  assert.equal(run.code, 0, showP(run));
  assert.equal(run.requests.length, replies.length, `it should send the model ${String(replies.length)} request(s)\n${showP(run)}`);
  return run;
}

/** The data of every event anywhere in `value`, by the event's id. */
export function eventData(value: unknown): Map<string, unknown> {
  const found = new Map<string, unknown>();
  const walk = (v: unknown): void => {
    if (v === null || typeof v !== "object") return;
    if ("id" in v && "type" in v && "data" in v) found.set(String(v.id), v.data);
    else Object.values(v).forEach(walk);
  };
  walk(value);
  return found;
}

/** The JSON a proposal's request holds between its `<proposal>` delimiters. */
export function proposalData(request: Request): unknown {
  const inner = /<proposal>([\s\S]*)<\/proposal>/.exec(userText(request))?.[1];
  assert.ok(inner !== undefined, `the request has no <proposal>...</proposal>:\n${userText(request).slice(0, 2000)}`);
  return JSON.parse(inner);
}

/** The events a retro's request holds, and a proposal's. */
export const retroEvents = (request: Request): Map<string, unknown> => eventData(retroData(request).value);
export const proposalEvents = (request: Request): Map<string, unknown> => eventData(proposalData(request));

/** The events `flight ask`'s tool results hold; the last request repeats every result before it. */
export const askedEvents = (run: ProposeRun): Map<string, unknown> =>
  eventData(toolResultTexts(run.requests.slice(-1)).map((text) => JSON.parse(text) as unknown));

// ---------------------------------------------------------------------------------------------------------
// The runs of criterion 10.

const QUESTION = "Which decisions were taken, and why?";
const ofType = (events: readonly Event[], type: string): string => events.find((e) => e.type === type)!.id;

export const askOnFactory = (): Promise<ProposeRun> =>
  runOn(
    FREE_TEXT,
    ["ask", QUESTION],
    [
      toolUse("describe_log", {}),
      toolUse("list_deliveries", {}),
      toolUse("delivery_facts", {}),
      toolUse("read_delivery", { delivery: A }),
      toolUse("find_events", { type: DECIDED }),
      toolUse("find_events", { type: MERGED }),
      toolUse("find_events", { type: NOTED }),
      answer("One decision allowed a stop.", [ofType(FREE_TEXT, DECIDED)]),
    ],
  );

export const askOnOrc = (): Promise<ProposeRun> =>
  runOn(
    ORC_FREE_TEXT,
    ["ask", QUESTION],
    [
      toolUse("describe_log", {}),
      toolUse("list_deliveries", {}),
      toolUse("delivery_facts", {}),
      toolUse("read_delivery", { delivery: ORC_DELIVERY }),
      toolUse("find_events", { type: "orc.friction.noted.v1" }),
      toolUse("find_events", { type: "orc.owner.decided.v1" }),
      answer("One decision allowed a stop.", [ofType(ORC_FREE_TEXT, "orc.owner.decided.v1")]),
    ],
  );

export const retroOnOrc = (): Promise<ProposeRun> => runOn(ORC_FREE_TEXT, ["retro"], [ORC_RETRO_REPLY]);
export const proposeOnOrc = (): Promise<ProposeRun> => runOn(ORC_FREE_TEXT, ["propose"], [ORC_RETRO_REPLY, ORC_PROPOSAL_REPLY]);

export const RUNS = {
  "flight ask on a factory log": askOnFactory,
  "flight ask on a log of orc's events": askOnOrc,
  "flight retro on a log of orc's events": retroOnOrc,
  "flight propose on a log of orc's events": proposeOnOrc,
} as const;

const hash = (value: unknown): string =>
  createHash("sha256")
    .update(typeof value === "string" ? value : JSON.stringify(value))
    .digest("hex");

export function snapshot(run: ProposeRun): Record<string, string> {
  // The replayed replies' own ids count up over the test process; nothing else in a request is left out.
  const texts = run.requests.map((r) => r.body.replace(/\b(toolu|msg)_acceptance_\w+/g, "$1"));
  const bodies = run.requests.map(body);
  return {
    "the requests, whole": hash(texts),
    "the requests' instructions": hash(bodies.map((b) => b.system)),
    "the requests' tools": hash(bodies.map((b) => b.tools ?? null)),
    ...Object.fromEntries(toolResultTexts(run.requests.slice(-1)).map((text, i) => [`tool result ${String(i + 1)}`, hash(text)])),
    stdout: hash(run.stdout),
    "the gh commands": hash(run.runs.map((r) => [r.file, r.args, r.input])),
  };
}
