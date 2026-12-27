// What `flight retro` and `flight propose` print and send on more logs of orc's events than the seeded one, for outcome
// 002's criterion 8: with --since, with friction notes, and with too few changes. fixtures/orc-retro-before.json holds
// what these runs gave at f274c7b, before the retro learnt the factory's catalogue, one SHA-256 per part of a run.

import { createHash } from "node:crypto";

import type { Event } from "./fixtures/events.ts";
import { GOOD, PROPOSE_EVENTS, proposalReply, RETRO_REPLY } from "./fixtures/propose.ts";
import { DETAIL_EVENTS, onlyDeliveries, RANGE } from "./fixtures/retro.ts";
import { flightWith } from "./propose-support.ts";
import { body, retroSetup } from "./retro-support.ts";

type Snapshot = Record<string, unknown>;

const hash = (value: unknown): string => createHash("sha256").update(JSON.stringify(value)).digest("hex");

async function snapshot(events: readonly Event[], argv: string[]): Promise<Snapshot> {
  const { log, env } = retroSetup(events);
  const run = await flightWith([...argv, "--log", log], { env, replies: [RETRO_REPLY, proposalReply(GOOD)], answer: "y" });
  return {
    code: run.code,
    requests: run.requests.length,
    "the requests' bodies": hash(run.requests.map(body)),
    stdout: hash(run.stdout),
    "the gh commands": hash(run.runs.map((r) => [r.file, r.args, r.input])),
    "the question": run.stderr.split(/\r?\n/).filter((l) => l.startsWith("Open this proposal")),
  };
}

export const RUNS = {
  "flight retro on changes with friction notes": () => snapshot(DETAIL_EVENTS, ["retro"]),
  "flight retro --since": () => snapshot(PROPOSE_EVENTS, ["retro", "--since", "2026-11-01"]),
  "flight retro on one accepted change": () => snapshot(onlyDeliveries(RANGE.first, RANGE.sentBack), ["retro"]),
  "flight propose on changes with friction notes": () => snapshot(PROPOSE_EVENTS, ["propose"]),
} as const;
