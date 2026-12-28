// Outcome 003, criteria 2 and 3: what `flight export` writes of an event's data on a factory log, and that it is the text
// `flight retro` sends the model for the same event, but for other projects' names.
// That the two share one filter and one list, rather than copies, shows here only as their giving the same text, on many
// forms of it; 003-safe-fields.test.ts does the same for every field of every type.

import { test } from "node:test";
import assert from "node:assert/strict";

import { event } from "./fixtures/factory.ts";
import {
  EXPORT_LOG,
  exportedData,
  FORMS_LOG,
  NOTE,
  PUBLISHED,
  PUBLISHED_EVENTS,
  SAFE_TEXT,
  UNKNOWN_IN_THE_EXPORT,
  UNKNOWN_IN_THE_RETRO,
  UNKNOWN_LOG,
} from "./fixtures/factory-export.ts";
import { dataById, exportByDefault, exportOf, factoryPlace, sentByRetro } from "./factory-export-support.ts";

test("003.2 the export's data has [path], [email address] and [project] in place of what its text holds, and all else as the log holds it", async () => {
  const data = dataById(await exportOf(EXPORT_LOG));
  for (const e of PUBLISHED_EVENTS) assert.deepEqual(data.get(e.id), exportedData(e), `${e.type} ${e.id}`);
});

test("003.2 a text field the catalogue does not know is filtered in the export at any depth, on every type, with numbers, true, false and null as logged", async () => {
  const data = dataById(await exportOf(UNKNOWN_LOG));
  for (const e of PUBLISHED_EVENTS) assert.deepEqual(data.get(e.id), { ...exportedData(e), ...UNKNOWN_IN_THE_EXPORT }, `${e.type} ${e.id}`);
});

test("003.2 the export leaves out a friction note's issue, and keeps a created task's, which is a number", async () => {
  const data = dataById(await exportOf(EXPORT_LOG));
  assert.deepEqual(Object.keys(data.get(NOTE.id) as object).sort(), ["by", "session", "title"]);
  const task = PUBLISHED_EVENTS.find((e) => e.type === "factory.task.created.v1")!;
  assert.equal((data.get(task.id) as { issue?: unknown }).issue, 12);
});

test("003.2 a safe field stays as logged when another project in the log has its value for a name, and other text does not", async () => {
  const claude = event("003 a project named claude", "2026-12-10 08:30", "factory.session.started.v1", { project: "claude", change: null, delivery: null }, { harness: "codex" });
  const [session, ...rest] = PUBLISHED_EVENTS;
  const said = { ...session!, data: { ...session!.data, comment: "Claude ran claude-opus-5-5" } };
  const data = dataById(await exportOf([claude, said, ...rest]));
  assert.deepEqual(data.get(said.id), { ...session!.data, harness: "claude", comment: "[project] ran claude-opus-5-5" });
});

/** The data of every flight-recorder event that the retro sends and the export writes, side by side. */
async function sideBySide(log: typeof EXPORT_LOG): Promise<{ type: string; id: string; sent: Record<string, unknown>; written: Record<string, unknown> }[]> {
  const place = factoryPlace(log);
  const written = dataById((await exportByDefault(place)).lines);
  const sent = await sentByRetro(place);
  const both = PUBLISHED_EVENTS.filter((e) => sent.has(e.id)).map(({ id, type }) => {
    assert.ok(written.has(id), `the export does not hold ${type} ${id}`);
    return { type, id, sent: sent.get(id) as Record<string, unknown>, written: written.get(id) as Record<string, unknown> };
  });
  // Every type but the two that belong to no outcome, which a retro does not send.
  const types = Object.keys(SAFE_TEXT).filter((t) => t !== "factory.session.started.v1" && t !== "factory.eval.finished.v2");
  assert.deepEqual([...new Set(both.map((e) => e.type))].sort(), types.sort(), "fixture: the types the retro sends");
  return both;
}

const withoutIssue = (type: string, { issue, ...rest }: Record<string, unknown>): Record<string, unknown> =>
  type === "factory.friction.noted.v1" || issue === undefined ? rest : { ...rest, issue };

test("003.3 for the same event, flight retro sends the model and flight export writes the same data, whatever form its text has, but for a note's issue", async () => {
  for (const { type, id, sent, written } of await sideBySide(FORMS_LOG)) {
    // The fixture's own fields that name another project are the next test's.
    const { command: _c, failed: _f, allowed: _a, ...sentRest } = withoutIssue(type, sent);
    const { command: _wc, failed: _wf, allowed: _wa, ...writtenRest } = written;
    assert.deepEqual(writtenRest, sentRest, `${type} ${id}`);
  }
});

test("003.3 for the same event, flight retro keeps another project's name in the text it sends the model, and flight export replaces it", async () => {
  for (const { type, id, sent, written } of await sideBySide(UNKNOWN_LOG)) {
    assert.deepEqual({ comment: sent.comment, extra: sent.extra }, UNKNOWN_IN_THE_RETRO, `${type} ${id}, as the retro sends it`);
    assert.deepEqual({ comment: written.comment, extra: written.extra }, UNKNOWN_IN_THE_EXPORT, `${type} ${id}, as ${PUBLISHED}'s export writes it`);
  }
});
