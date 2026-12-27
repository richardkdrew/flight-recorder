// Outcome 002, criterion 10, which must still hold: `flight ask`'s requests and tool results, on both logs, and `flight
// retro` and `flight propose` on orc's log, are what they were before the retro filtered a factory log's free text.
// The logs hold paths and addresses in their free text, so a filter that reached any of these runs would show.
// (002-orc-unchanged.test.ts and 002-orc-retro-unchanged.test.ts do the same on logs with none.)

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Event } from "./fixtures/events.ts";
import { ORC_NOTES, ORC_OTHER_TEXT, PRIVATE_TEXT_EVENTS } from "./fixtures/free-text.ts";
import { FILTERED_NOTE } from "./fixtures/private-notes.ts";
import { askedEvents, askOnFactory, askOnOrc, proposeOnOrc, retroEvents, retroOnOrc, RUNS, snapshot } from "./free-text-support.ts";

const BEFORE = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "free-text-before.json"), "utf8")) as Record<string, unknown>;

for (const [name, run] of Object.entries(RUNS)) {
  test(`002.10 ${name} whose free text holds paths and addresses sends and prints what it did before, byte for byte`, async () => {
    assert.deepEqual(snapshot(await run()), BEFORE[name]);
  });
}

function assertAsLogged(given: ReadonlyMap<string, unknown>, events: readonly Event[]): void {
  assert.ok(events.length > 0, "fixture: no such event");
  for (const e of events) assert.deepEqual(given.get(e.id), e.data, `${e.type} ${e.id}`);
}

for (const [log, ask, events] of [
  ["a factory log", askOnFactory, PRIVATE_TEXT_EVENTS],
  ["a log of orc's events", askOnOrc, [...ORC_NOTES, ...ORC_OTHER_TEXT]],
] as const) {
  test(`002.10 on ${log}, flight ask's tools return each event's free text as the log holds it`, async () => {
    assertAsLogged(askedEvents(await ask()), events);
  });
}

for (const [command, run] of [
  ["retro", retroOnOrc],
  ["propose", proposeOnOrc],
] as const) {
  test(`002.10 on a log of orc's events, flight ${command} still filters the friction notes and nothing else`, async () => {
    const sent = retroEvents((await run()).requests[0]!);
    for (const note of ORC_NOTES) assert.deepEqual(sent.get(note.id), { note: FILTERED_NOTE }, note.id);
    assertAsLogged(sent, ORC_OTHER_TEXT);
  });
}
