// Outcome 002, criterion 9: on a factory log, every free-text field of the factory's catalogue (a friction note's `title`
// and `issue`, and the `reason` on decisions and merges) has its paths and email addresses replaced in what `flight
// retro` prints, in what it sends the model and in what a proposal receives.
// The retro prints no reason and no note's issue, and already filtered the titles it prints, so what it prints is
// checked together with what it sends.

import { test } from "node:test";
import assert from "node:assert/strict";

import type { Event } from "./fixtures/events.ts";
import { DECIDED, filteredData, FREE_TEXT, FREE_TEXT_PROPOSAL, FREE_TEXT_RETRO, MERGED, NOTED, NOTES, PRIVATE, PRIVATE_TEXT_EVENTS } from "./fixtures/free-text.ts";
import { SAFE, SENT, UNKNOWN_FILTERED, UNKNOWN_TEXT, UNKNOWN_TEXT_PROPOSAL, UNKNOWN_TEXT_RETRO } from "./fixtures/unknown-text.ts";
import { proposalEvents, retroEvents, runOn } from "./free-text-support.ts";
import { showP, type ProposeRun } from "./propose-support.ts";
import { lines, type Request } from "./support.ts";

const retro = (): Promise<ProposeRun> => runOn(FREE_TEXT, ["retro"], [FREE_TEXT_RETRO]);
const propose = (): Promise<ProposeRun> => runOn(FREE_TEXT, ["propose"], [FREE_TEXT_RETRO, FREE_TEXT_PROPOSAL]);

/** Each of `events` is in `sent` with its data as the log holds it, but for its free text, which is filtered. */
function assertFiltered(sent: ReadonlyMap<string, unknown>, events: readonly Event[]): void {
  assert.ok(events.length > 0, "fixture: no such event");
  for (const e of events) assert.deepEqual(sent.get(e.id), filteredData(e), `${e.type} ${e.id}, as sent to the model`);
}

const ofType = (events: readonly Event[], type: string): Event[] => events.filter((e) => e.type === type);

const FIELDS = [
  ["the reason of every decision", DECIDED],
  ["the reason of every merge", MERGED],
  ["the title and the issue of every friction note", NOTED],
] as const;

for (const [what, type] of FIELDS) {
  test(`002.9 flight retro sends the model ${what} with [path] and [email address] in place of its paths and addresses`, async () => {
    assertFiltered(retroEvents((await retro()).requests[0]!), ofType(FREE_TEXT, type));
  });

  test(`002.9 flight propose's proposal receives ${what} its causes cite with [path] and [email address] in place of its paths and addresses`, async () => {
    const run = await propose();
    assertFiltered(retroEvents(run.requests[0]!), ofType(FREE_TEXT, type));
    assertFiltered(proposalEvents(run.requests[1]!), ofType(PRIVATE_TEXT_EVENTS, type));
  });
}

/** The run prints each private note's filtered title, and neither its stdout nor a request holds a path or an address. */
function assertNothingPrivate(run: ProposeRun): void {
  const plain = lines(run.stdout).map((l) => l.replace(/\\(?=[^\w\s])/g, ""));
  for (const { event, filtered } of NOTES) {
    assert.ok(plain.some((l) => l.includes(event.id) && l.includes(filtered.title!)), `no line holds the note ${event.id} and "${filtered.title!}"\n${showP(run)}`);
  }
  const held = (text: string): string[] => PRIVATE.filter((p) => text.includes(p));
  assert.deepEqual(held(plain.join("\n")), [], `stdout holds these\n${showP(run)}`);
  run.requests.forEach((request: Request, i) => assert.deepEqual(held(request.body), [], `request ${String(i + 1)} to the model holds these`));
}

test("002.9 neither what flight retro prints nor what it sends the model holds a path or an email address from a factory log's free text", async () => {
  assertNothingPrivate(await retro());
});

test("002.9 neither what flight propose prints nor its two requests to the model hold a path or an email address from a factory log's free text", async () => {
  assertNothingPrivate(await propose());
});

// ---------------------------------------------------------------------------------------------------------
// The catalogue names the safe fields (ids, commits, numbers and fixed values) and every other text value is filtered,
// so a text field the catalogue does not know yet is filtered too.

const COMMANDS = [
  [
    "flight retro sends the model",
    async () => retroEvents((await runOn(UNKNOWN_TEXT, ["retro"], [UNKNOWN_TEXT_RETRO])).requests[0]!),
  ],
  [
    "flight propose's proposal receives",
    async () => proposalEvents((await runOn(UNKNOWN_TEXT, ["propose"], [UNKNOWN_TEXT_RETRO, UNKNOWN_TEXT_PROPOSAL])).requests[1]!),
  ],
] as const;

const fieldsOf = (sent: ReadonlyMap<string, unknown>, e: Event): Record<string, unknown> => {
  const data = sent.get(e.id);
  assert.ok(data !== null && typeof data === "object", `${e.type} ${e.id} was not sent with its data`);
  return data as Record<string, unknown>;
};

for (const [what, sentBy] of COMMANDS) {
  test(`002.9 ${what} a text field the catalogue does not know, such as data.comment or a nested data.extra.note, with [path] and [email address] in place of its paths and addresses`, async () => {
    const sent = await sentBy();
    for (const e of SENT) {
      const { comment, extra } = fieldsOf(sent, e);
      assert.deepEqual({ comment, extra }, UNKNOWN_FILTERED, `${e.type} ${e.id}`);
    }
  });

  test(`002.9 ${what} the safe fields of every event as logged, beside an unknown field that is filtered`, async () => {
    const sent = await sentBy();
    for (const [type, safe] of Object.entries(SAFE)) {
      const events = ofType(SENT, type);
      for (const field of safe) assert.ok(events.some((e) => field in e.data), `fixture: no ${type} holds ${field}`);
      for (const e of events) {
        const data = fieldsOf(sent, e);
        for (const field of safe) assert.deepEqual(data[field], e.data[field], `${type} ${e.id}, its ${field}`);
        assert.deepEqual(data, { ...e.data, ...UNKNOWN_FILTERED }, `${type} ${e.id}, all of its data`);
      }
    }
  });
}
