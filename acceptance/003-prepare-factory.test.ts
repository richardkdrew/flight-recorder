// Outcome 003, criterion 6: `flight prepare`, on the data set `flight export` writes from a factory log, answers the five
// suggested questions and runs the retro through the factory's catalogue and prompts, and writes a file of the shape it
// writes today, whose `prompts` are the factory's.
// The retro's sections differ from orc's as `flight retro`'s do; here they must be what retro() returns for the events.
// retro() also gives `catalogue`, which the file may hold or leave out: the outcome does not say.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as core from "../packages/core/src/index.ts";
import { anthropicRunner } from "../apps/cli/src/model.ts";
import { openLog } from "../apps/cli/src/sqlite-log.ts";
import { EXPORT_LOG, FIRST, LATE, NOTE, PUBLISHED_EVENTS, REVIEW_B, RUN_A, RUN_B, SECOND, STOP_A } from "./fixtures/factory-export.ts";
import { FIVE_QUESTIONS, sortKeys, type PublishedLine } from "./fixtures/prepare.ts";
import { answer, notEnoughData, retroReply, toolUse, type Reply } from "./fixtures/replies.ts";
import { systemText } from "./counted-support.ts";
import { exportByDefault, factoryPlace } from "./factory-export-support.ts";
import { eventsOf, linesOf, logOf, prepareEnv, prepareTo, preparedText, readPrepared, requestText, delimited, showR } from "./prepare-support.ts";
import { retroData } from "./retro-support.ts";
import { API_KEY, replay, ROOT, sha256, toolResultTexts } from "./support.ts";

const A = `flight-recorder/${FIRST}`;
const B = `flight-recorder/${SECOND}`;
const CREATED_B = PUBLISHED_EVENTS.find((e) => e.type === "factory.outcome.created.v1" && e.delivery === SECOND)!;

/** Where each id the replies cite must link: an event to itself, a delivery to its earliest event by time. */
const HREF: Readonly<Record<string, string>> = {
  [A]: `/timeline/#${LATE.id}`,
  [B]: `/timeline/#${CREATED_B.id}`,
  ...Object.fromEntries([RUN_A, RUN_B, STOP_A, REVIEW_B, NOTE].map((e) => [e.id, `/timeline/#${e.id}`])),
};
const linked = (ids: readonly string[]) => ids.map((id) => ({ href: HREF[id], id }));

const ANSWERS = [
  { text: "003-Q1: task 12 took one attempt, as did every other.", cites: [RUN_A.id, A] },
  { text: "003-Q2: task 12 waited on its rule stop.", cites: [STOP_A.id] },
  { text: "003-Q3: once, for task 14.", cites: [REVIEW_B.id, B] },
  null,
  { text: "003-Q5: one note so far.", cites: [NOTE.id] },
] as const;
const NEEDS = "003-Q4: more stops";

const facts = (): Reply => toolUse("delivery_facts", {});
const QUESTIONS: readonly (readonly Reply[])[] = [
  [facts(), answer(ANSWERS[0].text, [...ANSWERS[0].cites])],
  [facts(), answer(ANSWERS[1].text, [...ANSWERS[1].cites])],
  [toolUse("read_delivery", { delivery: B }), answer(ANSWERS[2].text, [...ANSWERS[2].cites])],
  [notEnoughData(NEEDS)],
  [toolUse("find_events", { type: "factory.friction.noted.v1" }), answer(ANSWERS[4].text, [...ANSWERS[4].cites])],
];
const RETRO = retroReply([{ text: "003-CAUSE: both outcomes were stopped once.", cites: [STOP_A.id, B] }], [{ text: "003-WELL: the builds ended well.", cites: [RUN_A.id, RUN_B.id] }]);

const prompt = (name: string): string => join(ROOT, "packages", "core", "prompts", name);

async function prepared() {
  const place = factoryPlace(EXPORT_LOG);
  await exportByDefault(place);
  const file = join(place.dir, "prepared.json");
  const run = await prepareTo(place.out, file, { env: prepareEnv(place.dir), replies: [...QUESTIONS.flat(), RETRO] });
  assert.equal(run.code, 0, showR(run));
  return { run, file, dataSet: place.out, value: readPrepared(file, run), lines: linesOf(readFileSync(place.out, "utf8")) };
}

/** What retro() returns for the data set's events, without its record, its citations as links. */
async function coreRetro(lines: readonly PublishedLine[]): Promise<Record<string, unknown>> {
  assert.equal(eventsOf(lines).length, PUBLISHED_EVENTS.length);
  const opened = openLog(logOf(lines).log);
  assert.ok(opened.ok, "the comparison log could not be opened");
  try {
    const result = await core.retro({
      log: opened.value.reader,
      model: anthropicRunner(API_KEY, replay([RETRO]).fetch as typeof fetch),
      prompt: readFileSync(core.RETRO_PROMPT_URL, "utf8"),
      factoryPrompt: readFileSync(core.RETRO_FACTORY_PROMPT_URL, "utf8"),
      clock: () => 0,
    });
    assert.ok(result.ok && result.value.kind === "retro", `the comparison retro() failed: ${JSON.stringify(result)}`);
    const { record: _record, causes, wentWell, ...rest } = result.value;
    const links = <T extends { readonly cites: readonly string[] }>(items: readonly T[]) => items.map((item) => ({ ...item, cites: linked(item.cites) }));
    return JSON.parse(JSON.stringify({ ...rest, causes: links(causes), wentWell: links(wentWell) })) as Record<string, unknown>;
  } finally {
    opened.value.close();
  }
}

test("003.6 flight prepare on a factory log's export answers the five suggested questions, each citation linked to its event or its outcome's earliest", async () => {
  const { value } = await prepared();
  assert.deepEqual(
    value.answers,
    FIVE_QUESTIONS.map((question, i) => {
      const said = ANSWERS[i];
      return said ? { kind: "answer", question, text: said.text, cites: linked(said.cites) } : { kind: "not_enough_data", question, needs: NEEDS };
    }),
  );
});

test("003.6 flight prepare on a factory log's export asks each question with the factory's ask prompt, and its tools count the factory's deliveries", async () => {
  const { run } = await prepared();
  const requests = run.requests.slice(0, QUESTIONS.flat().length);
  const asks = readFileSync(prompt("ask-factory.md"), "utf8");
  let at = 0;
  for (const [i, replies] of QUESTIONS.entries()) {
    for (const request of requests.slice(at, at + replies.length)) {
      assert.equal(systemText(request), asks, `question ${String(i + 1)}'s instructions`);
      assert.ok(requestText(request).includes(delimited(FIVE_QUESTIONS[i]!)), `question ${String(i + 1)} is not in its request`);
    }
    at += replies.length;
  }
  const [result] = toolResultTexts(requests.slice(1, 2));
  assert.deepEqual((JSON.parse(result!) as { deliveries: { delivery: string }[] }).deliveries.map((d) => d.delivery).sort(), [A, B]);
});

test("003.6 flight prepare on a factory log's export runs the retro with the factory's retro prompt over the outcomes made Complete, and writes what retro() returns", async () => {
  const { run, value, lines } = await prepared();
  assert.equal(run.requests.length, QUESTIONS.flat().length + 1, showR(run));
  const last = run.requests.at(-1)!;
  assert.equal(systemText(last), readFileSync(prompt("retro-factory.md"), "utf8"));
  assert.deepEqual((retroData(last).value as { outcomes: { delivery: string }[] }).outcomes.map((o) => o.delivery), [A, B]);
  const { catalogue: _held, ...held } = value.retro as Record<string, unknown>;
  const { catalogue: _expected, ...expected } = await coreRetro(lines);
  assert.deepEqual(held, expected);
});

test("003.6 the file flight prepare writes from a factory log's export has today's shape, and the hashes of the factory's ask and retro prompts", async () => {
  const { run, file, dataSet, value } = await prepared();
  assert.deepEqual(Object.keys(value).sort(), ["answers", "dataSet", "format", "model", "prompts", "retro"]);
  assert.equal(value.format, 1);
  assert.equal(value.model, "claude-sonnet-5-5");
  assert.deepEqual(value.dataSet, { events: PUBLISHED_EVENTS.length, sha256: sha256(dataSet) });
  assert.deepEqual(value.prompts, { ask: sha256(prompt("ask-factory.md")), retro: sha256(prompt("retro-factory.md")) });
  const { catalogue: _catalogue, ...retro } = value.retro as Record<string, unknown>;
  assert.deepEqual(Object.keys(retro).sort(), ["causes", "changes", "kind", "leftOut", "otherNotes", "since", "wentWell"]);
  assert.equal(preparedText(file, run), `${JSON.stringify(sortKeys(value), null, 2)}\n`, "it is not indented by two spaces with sorted keys");
});
