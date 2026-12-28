// Outcome 003, criterion 5: on a factory log, each exported event's `pull_request` comes from the `pr` of its task's
// `factory.task.pushed.v2` and `factory.task.merged.v2` events, without running `gh` (which `exportOf()` checks).

import { test } from "node:test";
import assert from "node:assert/strict";

import type { Event } from "./fixtures/events.ts";
import { EXPORT_LOG, PULL_REQUEST_OF, PUBLISHED_EVENTS } from "./fixtures/factory-export.ts";
import { exportOf } from "./factory-export-support.ts";

const url = (n: number): string => `https://github.com/richardkdrew/flight-recorder/pull/${String(n)}`;

async function assertLinks(events: readonly Event[], expected: string | null): Promise<void> {
  assert.ok(events.length > 0, "fixture: no such event");
  const links = new Map((await exportOf(EXPORT_LOG)).map((l) => [l.id, l.pull_request]));
  for (const e of events) assert.equal(links.get(e.id), expected, `${e.type} ${e.id}, of task ${String(e.change)}`);
}

const ofTask = (task: string): Event[] => PUBLISHED_EVENTS.filter((e) => e.change === task);

for (const [task, what] of [
  ["12", "pushed twice and merged as one pull request, whose number another project's task 12, an eval's and a retired event do not change"],
  ["13", "pushed and never merged"],
  ["14", "whose merge alone names one"],
] as const) {
  test(`003.5 every event of a task ${what} has that pull request's address on richardkdrew/flight-recorder`, async () => {
    await assertLinks(ofTask(task), url(PULL_REQUEST_OF[task]!));
  });
}

test("003.5 pull_request is null for every event of a task the log names two pull requests for", async () => {
  await assertLinks(ofTask("15"), null);
});

test("003.5 pull_request is null for every event of a task that only its checks, a retired event and other projects' tasks of its number name one for", async () => {
  await assertLinks(ofTask("16"), null);
});

test("003.5 pull_request is null for an event with no task: an outcome's, a session's and a friction note's", async () => {
  const none = PUBLISHED_EVENTS.filter((e) => e.change === null);
  for (const type of ["factory.outcome.status_changed.v1", "factory.session.started.v1", "factory.friction.noted.v1"]) {
    assert.ok(none.some((e) => e.type === type), `fixture: no ${type}`);
  }
  await assertLinks(none, null);
});
