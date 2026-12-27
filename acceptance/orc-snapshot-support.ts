// What the commands do today on orc's events, for the "must still hold" criteria of outcome 002 (002.5 and 002.8): one
// SHA-256 per part of a run, so a test that fails names the part that changed. fixtures/orc-before-factory.json holds
// what these runs gave at 670920a, the commit this change started from.
//
// A request's tool-use ids are the replay's own, so only what the command puts in a request is kept: its model, its
// instructions, its tools, its first message and the results of its tools.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { join } from "node:path";

import { exportSetup, exportTo, exported, showE } from "./export-support.ts";
import { preparedText, prepareSetup, prepareTo, showR } from "./prepare-support.ts";
import { proposalReply } from "./fixtures/propose.ts";
import { answer, retroReply, toolUse } from "./fixtures/replies.ts";
import { propose, showP } from "./propose-support.ts";
import { body, retroSetup } from "./retro-support.ts";
import { envFor, flight, show, tempDir, toolResultTexts, type Request } from "./support.ts";

/** The name of each part of a run, and the SHA-256 of what it was. */
export type Snapshot = Record<string, string>;

const hash = (value: unknown): string =>
  createHash("sha256")
    .update(typeof value === "string" ? value : JSON.stringify(value))
    .digest("hex");

/** The parts of what a run sent to the model, each over all its requests in order. */
function sent(requests: readonly Request[]): Snapshot {
  const bodies = requests.map((request) => body(request) as Record<string, unknown> & { messages: unknown[] });
  const parts: Snapshot = {
    "the requests' model and max_tokens": hash(bodies.map((b) => [b.model, b.max_tokens])),
    "the requests' instructions": hash(bodies.map((b) => b.system)),
    "the requests' tools": hash(bodies.map((b) => b.tools ?? null)),
    "the requests' first messages": hash(bodies.map((b) => b.messages[0])),
  };
  for (const [i, text] of toolResultTexts(requests.slice(-1)).entries()) parts[`tool result ${String(i + 1)}`] = hash(text);
  return parts;
}

/** Events of the synthetic data set: tide-alerts' rules stop, and two changes' acceptances (AC71 cites them too). */
const RULES_STOP = "da640d83103eb43bedc8dd972aa6cdca";
const ACCEPTED = "7176e8b04f2fbf046a94c29f897ecad3";
const OTHER_ACCEPTED = "ca8f0134badedce13d5029c246066cdd";

const RETRO_REPLY = retroReply(
  [{ text: "Changes waited hours on the owner.", cites: [RULES_STOP, ACCEPTED, OTHER_ACCEPTED] }],
  [{ text: "One change was accepted the first time.", cites: [OTHER_ACCEPTED] }],
);

/** A log that `flight seed` writes, with an environment to run on it. */
async function seededLog(): Promise<{ log: string; env: Record<string, string> }> {
  const dir = tempDir();
  const env = envFor(join(dir, "home"), join(dir, "state"));
  const log = join(dir, "seeded.db");
  const run = await flight(["seed", log], { env });
  assert.equal(run.code, 0, show(run));
  return { log, env };
}

const READS = [
  toolUse("describe_log", {}),
  toolUse("list_deliveries", {}),
  toolUse("delivery_facts", {}),
  toolUse("find_events", {}),
  toolUse("find_events", { type: "orc.run.escalated.v1" }),
];

export async function askOnSeededLog(): Promise<Snapshot> {
  const { log, env } = await seededLog();
  const run = await flight(["ask", "Which change waited longest?", "--log", log], {
    env,
    replies: [...READS, answer("tide-alerts waited longest.", [RULES_STOP])],
  });
  assert.equal(run.code, 0, show(run));
  return { ...sent(run.requests), stdout: hash(run.stdout) };
}

export async function askOnEmptyLog(): Promise<Snapshot> {
  const { log, env } = retroSetup([]);
  const run = await flight(["ask", "Which change waited longest?", "--log", log], { env, replies: [...READS, answer("None.", [RULES_STOP])] });
  // Nothing can be cited from an empty log, so the answer is withheld.
  assert.equal(run.code, 1, show(run));
  return { ...sent(run.requests), stdout: hash(run.stdout) };
}

export async function retroOnSeededLog(): Promise<Snapshot> {
  const { log, env } = await seededLog();
  const run = await flight(["retro", "--log", log], { env, replies: [RETRO_REPLY] });
  assert.equal(run.code, 0, show(run));
  return { ...sent(run.requests), stdout: hash(run.stdout) };
}

export async function proposeOnSeededLog(): Promise<Snapshot> {
  const { log, env } = await seededLog();
  const proposal = proposalReply({
    title: "Tell the owner when a run stops",
    problem: "Runs waited hours before anyone saw that they had stopped.",
    change: "Send a notification when a run stops.",
    cites: [RULES_STOP, ACCEPTED],
  });
  const run = await propose(["--log", log], { env, replies: [RETRO_REPLY, proposal], answer: "y" });
  assert.equal(run.code, 0, showP(run));
  assert.equal(run.runs.length, 1, showP(run));
  const [gh] = run.runs;
  return { ...sent(run.requests), stdout: hash(run.stdout), "the gh command": hash([gh!.file, gh!.args, gh!.input]) };
}

export async function prepareRun(): Promise<Snapshot> {
  const { dataSet, out, env } = prepareSetup();
  const run = await prepareTo(dataSet, out, { env });
  assert.equal(run.code, 0, showR(run));
  // The file holds the SHA-256 of prompts/ask.md and of prompts/retro.md.
  return { ...sent(run.requests), "the prepared file": hash(preparedText(out, run)) };
}

export async function exportRun(): Promise<Snapshot> {
  const { log, out, env } = exportSetup();
  const run = await exportTo(out, log, { env });
  assert.equal(run.code, 0, showE(run));
  return { "the exported file": hash(exported(out, run)), "the gh command": hash(run.runs.map((r) => [r.file, r.args])) };
}

export const RUNS = {
  "flight ask on a seeded log": askOnSeededLog,
  "flight ask on a log with no events": askOnEmptyLog,
  "flight retro on a seeded log": retroOnSeededLog,
  "flight propose on a seeded log": proposeOnSeededLog,
  "flight prepare": prepareRun,
  "flight export": exportRun,
} as const;
