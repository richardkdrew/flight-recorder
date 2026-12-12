// AC82 (existing): a file `flight prepare` writes still has `format` 1 and exactly the keys AC49 to AC52 give for the
// file, its answers and its retro; every row in `retro.changes[].rows` has exactly the keys answer, answerId, stop
// and waitedMinutes, and its `stop` exactly kind, id, escalation and count (kind escalated), kind, id, command and
// outcome (kind command), or kind alone (kind none).
//
// The data set is made here so the rows hold every kind of stop, and a decision with a verdict at the same second.

import { test } from "node:test";
import assert from "node:assert/strict";

import { FIVE_QUESTIONS, PREFIX, jsonl, pid, type PublishedLine } from "./fixtures/prepare.ts";
import { notEnoughData, retroReply } from "./fixtures/replies.ts";
import { prepareSetup, prepareTo, readPrepared, showR } from "./prepare-support.ts";

const SOURCE = "orc@" + "8".repeat(40);
const COMMIT = "c8".repeat(20);

function lineOf(d: { label: string; change: string; pr: number }, name: string, time: string, type: string, data: Record<string, unknown>): PublishedLine {
  return {
    change: d.change,
    data,
    delivery: pid(`ac82 delivery ${d.label}`),
    id: pid(`ac82 ${d.label} ${name}`),
    project: "flight-recorder",
    pull_request: `${PREFIX}${String(d.pr)}`,
    source: SOURCE,
    time: `2026-11-${time}:00+00:00`,
    type,
  };
}

const decided = (decision: string) => ({ commit: COMMIT, decision, despite_review: false, questions: 0, reviewed_commit: COMMIT, version: "1" });
const command = (name: string, outcome = "succeeded") => ({ command: name, outcome, seconds: 900 });
const engineering = { agent: "engineering", outcome: "succeeded", seconds: 600 };

const K = { label: "k", change: "rows-of-every-stop", pr: 40 };
const L = { label: "l", change: "rows-with-an-escalation", pr: 41 };

const LINES: readonly PublishedLine[] = [
  // An answer with nothing before it: a stop of kind none.
  lineOf(K, "answered", "03T09:00", "orc.owner.decided.v1", decided("answered")),
  lineOf(K, "build", "03T09:30", "orc.command.finished.v1", command("build")),
  lineOf(K, "sent-back", "03T10:00", "orc.owner.decided.v1", decided("sent back")),
  lineOf(K, "problems", "03T10:00", "orc.owner.judged.v1", { commit: COMMIT, verdict: "problems" }),
  lineOf(K, "eng", "03T10:30", "orc.agent.finished.v1", engineering),
  lineOf(K, "build2", "03T11:00", "orc.command.finished.v1", command("build")),
  lineOf(K, "accepted", "03T12:00", "orc.owner.decided.v1", decided("accepted")),

  lineOf(L, "eng", "04T09:00", "orc.agent.finished.v1", engineering),
  lineOf(L, "rules", "04T09:10", "orc.run.escalated.v1", { commit: COMMIT, count: 1, kind: "rules" }),
  lineOf(L, "stopped", "04T09:10", "orc.command.finished.v1", command("build", "stopped")),
  lineOf(L, "allowed", "04T09:40", "orc.owner.decided.v1", decided("allowed")),
  lineOf(L, "build", "04T10:00", "orc.command.finished.v1", command("build")),
  lineOf(L, "accepted", "04T11:00", "orc.owner.decided.v1", decided("accepted")),
];

const id = (d: { label: string }, name: string): string => pid(`ac82 ${d.label} ${name}`);

const REPLIES = [
  ...FIVE_QUESTIONS.map((_, i) => notEnoughData(`AC82-NOT-ENOUGH-${String(i)}`)),
  retroReply(
    [{ text: "AC82-CAUSE: builds waited on the owner.", cites: [id(K, "build"), id(L, "rules")] }],
    [{ text: "AC82-WENT-WELL: both were accepted.", cites: [id(K, "accepted"), id(L, "accepted")] }],
  ),
];

const keys = (value: unknown): string[] => Object.keys(value as object).sort();

type Row = { stop: { kind?: unknown } & Record<string, unknown> } & Record<string, unknown>;

async function prepared() {
  const { dataSet, out, env } = prepareSetup(jsonl(LINES));
  const run = await prepareTo(dataSet, out, { env, replies: REPLIES });
  assert.equal(run.code, 0, showR(run));
  return readPrepared(out, run);
}

test("AC82 the prepared file still has format 1 and exactly the keys AC49 to AC52 give for the file, its answers and its retro", async () => {
  const file = await prepared();
  assert.equal(file.format, 1);
  assert.deepEqual(keys(file), ["answers", "dataSet", "format", "model", "prompts", "retro"]);
  for (const a of file.answers as Record<string, unknown>[]) assert.deepEqual(keys(a), ["kind", "needs", "question"]);
  const retro = file.retro as { kind: unknown; causes: object[]; wentWell: object[] };
  assert.equal(retro.kind, "retro", `the retro should be of kind retro: ${JSON.stringify(retro).slice(0, 500)}`);
  assert.deepEqual(keys(retro), ["causes", "changes", "kind", "leftOut", "otherNotes", "since", "wentWell"]);
  for (const cause of retro.causes) assert.deepEqual(keys(cause), ["changes", "cites", "events", "text"]);
  for (const item of retro.wentWell) assert.deepEqual(keys(item), ["cites", "text"]);
});

test("AC82 every row in retro.changes[].rows has exactly answer, answerId, stop and waitedMinutes, and its stop the keys of its kind", async () => {
  const file = await prepared();
  const changes = (file.retro as { changes: { rows: Row[] }[] }).changes;
  const rows = changes.flatMap((c) => c.rows);
  const STOP_KEYS: Record<string, string[]> = {
    escalated: ["count", "escalation", "id", "kind"],
    command: ["command", "id", "kind", "outcome"],
    none: ["kind"],
  };
  for (const row of rows) {
    assert.deepEqual(keys(row), ["answer", "answerId", "stop", "waitedMinutes"], `a row's keys: ${JSON.stringify(row)}`);
    const expected = STOP_KEYS[String(row.stop.kind)];
    assert.ok(expected, `a row's stop has kind ${String(row.stop.kind)}: ${JSON.stringify(row)}`);
    assert.deepEqual(keys(row.stop), expected, `a stop of kind ${String(row.stop.kind)}: ${JSON.stringify(row.stop)}`);
  }
  const kinds = new Set(rows.map((r) => String(r.stop.kind)));
  assert.deepEqual([...kinds].sort(), ["command", "escalated", "none"], `fixture: the rows should hold every kind of stop: ${JSON.stringify(rows)}`);
});
