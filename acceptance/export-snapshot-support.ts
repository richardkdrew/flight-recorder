// What the commands do today, for outcome 003's "must still hold" criteria 7 and 9: one SHA-256 per part of a run, so a
// test that fails names the part that changed. fixtures/export-before.json holds what these runs gave at 1ccecd7, the
// commit this outcome started from.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import type { Event } from "./fixtures/events.ts";
import { B, byLabel, C, EXPORT_EVENTS, FR_PATH, hex } from "./fixtures/export.ts";
import { EXPORT_LOG } from "./fixtures/factory-export.ts";
import { FREE_TEXT, FREE_TEXT_PROPOSAL, FREE_TEXT_RETRO } from "./fixtures/free-text.ts";
import { answer, notEnoughData, retroReply, toolUse } from "./fixtures/replies.ts";
import { UNKNOWN_TEXT, UNKNOWN_TEXT_PROPOSAL, UNKNOWN_TEXT_RETRO } from "./fixtures/unknown-text.ts";
import { exportEnv, exported, exportTo, showE } from "./export-support.ts";
import { runOn, snapshot } from "./free-text-support.ts";
import { prepareEnv, preparedText, prepareTo, showR } from "./prepare-support.ts";
import { makeLog, tempDir } from "./support.ts";

type Snapshot = Record<string, string>;

const hash = (value: unknown): string =>
  createHash("sha256")
    .update(typeof value === "string" ? value : JSON.stringify(value))
    .digest("hex");

const orc = (label: string, type: string, data: Event["data"]): Event => ({
  ...byLabel("b1"),
  id: hex(label),
  time: "2026-11-02T15:00:00+00:00",
  type,
  data,
});

/** Private text on orc's log outside a note, which its export leaves as it is, and a note with fields besides. */
export const ORC_LOG: readonly Event[] = [
  ...EXPORT_EVENTS,
  orc("003 problem", "orc.problem.reported.v1", { issue: "tide-tables broke ~/issues/7.md, says a.b@example.com" }),
  orc("003 decided", "orc.owner.decided.v1", { decision: "accepted", reason: "see /Users/x/Projects/tide-tables", session: "./x" }),
  { ...orc("003 note", "orc.friction.noted.v1", { note: "tide-tables again, in ~/x", issue: "~/y", by: "/Users/x" }), change: null, delivery: null },
  { ...orc("003 accepted", "orc.owner.decided.v1", { decision: "accepted" }), change: C.change, delivery: C.id },
];

/** `flight export --log <orc's log>`, with a factory log where the factory keeps it. */
async function exportOrc() {
  const dir = tempDir();
  const env = exportEnv(dir);
  makeLog(join(dir, "state", "factory", "events.db"), EXPORT_LOG);
  const log = makeLog(join(dir, "log", "events.db"), ORC_LOG);
  mkdirSync(join(dir, "published"));
  const out = join(dir, "published", "events.jsonl");
  const run = await exportTo(out, log, { env });
  assert.equal(run.code, 0, showE(run));
  return { dir, out, run };
}

export async function exportOrcsLog(): Promise<Snapshot> {
  const { out, run } = await exportOrc();
  return {
    "the exported file": hash(exported(out, run)),
    "the gh commands": hash(run.runs.map((r) => [r.file, r.args])),
    stdout: hash(run.stdout.replaceAll(out, "<file>")),
    stderr: hash(run.stderr),
  };
}

const [DECIDED, NOTE] = [hex("003 decided"), hex("003 note")];
const REPLIES = [
  toolUse("delivery_facts", {}),
  answer("One change waited.", [B.id, DECIDED]),
  toolUse("describe_log", {}),
  toolUse("list_deliveries", {}),
  toolUse("read_delivery", { delivery: B.id }),
  answer("curated-export was accepted.", [DECIDED]),
  notEnoughData("more reviews"),
  notEnoughData("more escalations"),
  toolUse("find_events", { type: "orc.friction.noted.v1" }),
  answer("Paths came up twice.", [NOTE]),
  retroReply([{ text: "Both changes waited.", cites: [DECIDED, hex("003 accepted")] }], [{ text: "It was accepted.", cites: [B.id] }]),
];

/** `flight prepare` on the data set that export writes. */
export async function prepareOrcsExport(): Promise<Snapshot> {
  const { dir, out } = await exportOrc();
  const file = join(dir, "prepared.json");
  const run = await prepareTo(out, file, { env: prepareEnv(dir), replies: REPLIES });
  assert.equal(run.code, 0, showR(run));
  assert.equal(run.requests.length, REPLIES.length, showR(run));
  const { stdout: _stdout, ...sent } = snapshot({ ...run, awakeSeconds: 0, answers: [], runs: [] });
  return { ...sent, "the prepared file": hash(preparedText(file, run)), stdout: hash(run.stdout.replaceAll(out, "<data set>").replaceAll(file, "<file>")) };
}

/** Criterion 7's runs. */
export const ORC_RUNS = {
  [`flight export --log on orc's log, whose ${FR_PATH.split("/").at(-1)!} events hold private text in and out of notes`]: exportOrcsLog,
  "flight prepare on the data set exported from orc's log": prepareOrcsExport,
} as const;

/** Criterion 9's runs on a factory log; the frozen 002.5, 002.8 and 002.10 tests hold those on orc's, and flight ask's. */
export const FACTORY_RUNS = {
  "flight retro on a factory log whose known fields hold private text": async () => snapshot(await runOn(FREE_TEXT, ["retro"], [FREE_TEXT_RETRO])),
  "flight propose on a factory log whose known fields hold private text": async () => snapshot(await runOn(FREE_TEXT, ["propose"], [FREE_TEXT_RETRO, FREE_TEXT_PROPOSAL])),
  "flight retro on a factory log whose unknown fields hold private text": async () => snapshot(await runOn(UNKNOWN_TEXT, ["retro"], [UNKNOWN_TEXT_RETRO])),
  "flight propose on a factory log whose unknown fields hold private text": async () =>
    snapshot(await runOn(UNKNOWN_TEXT, ["propose"], [UNKNOWN_TEXT_RETRO, UNKNOWN_TEXT_PROPOSAL])),
} as const;
