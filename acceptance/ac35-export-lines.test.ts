// AC35: `flight export <file>` (taking `--log <file>` as `flight retro` does) writes to <file> one line for each
// event in the log whose project's last path segment is `flight-recorder`, and for no other event, in the log's
// order (`seq`); each line is one JSON object with no spaces between tokens and its keys in sorted order at every
// level, as in `data/synthetic/events.jsonl`, with exactly the keys `change`, `data`, `delivery`, `id`, `project`,
// `pull_request`, `source`, `time` and `type`; `change`, `delivery`, `id`, `source`, `time` and `type` equal the
// log's, `data` equals the log's (but for a friction note's `note`, AC37), so an agent event keeps its
// `input_tokens`, `cached_tokens`, `output_tokens` and `cost_usd`, and the file ends with a newline.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { EXPORTED_LABELS, byLabel, hex } from "./fixtures/export.ts";
import { canonical, exportSetup, exported, exportedEvents, exportedLines, exportTo, showE } from "./export-support.ts";

const KEYS = ["change", "data", "delivery", "id", "project", "pull_request", "source", "time", "type"];

async function exportFixture() {
  const { log, out, env } = exportSetup();
  const run = await exportTo(out, log, { env });
  assert.equal(run.code, 0, showE(run));
  return { run, out };
}

test("AC35 flight export --log writes one line for each event of flight-recorder, and no other, in the log's order (seq)", async () => {
  const { run, out } = await exportFixture();
  const ids = exportedEvents(out, run).map((e) => e.id);
  assert.deepEqual(ids, EXPORTED_LABELS.map(hex), `the export's events, in order\n${showE(run)}`);
});

test("AC35 each line is one JSON object with no spaces between tokens and its keys sorted at every level", async () => {
  const { run, out } = await exportFixture();
  for (const line of exportedLines(out, run)) {
    const parsed: unknown = JSON.parse(line);
    assert.ok(parsed !== null && typeof parsed === "object" && !Array.isArray(parsed), `not an object: ${line}`);
    assert.equal(line, canonical(parsed), "a line is not written with sorted keys and no spaces between tokens");
  }
});

test("AC35 each line has exactly the keys change, data, delivery, id, project, pull_request, source, time and type", async () => {
  const { run, out } = await exportFixture();
  for (const e of exportedEvents(out, run)) {
    assert.deepEqual(Object.keys(e).sort(), KEYS, `the keys of ${String(e.id)}`);
  }
});

test("AC35 change, delivery, id, source, time and type equal the log's, and data equals the log's but for a note's text", async () => {
  const { run, out } = await exportFixture();
  for (const e of exportedEvents(out, run)) {
    const label = EXPORTED_LABELS.find((l) => hex(l) === e.id);
    assert.ok(label, `the export holds an event not in the log: ${String(e.id)}`);
    const logged = byLabel(label);
    for (const key of ["change", "delivery", "id", "source", "time", "type"] as const) {
      assert.equal(e[key], logged[key], `${label}: ${key}`);
    }
    if (logged.type === "orc.friction.noted.v1") {
      const { note: _n, ...rest } = e.data as Record<string, unknown>;
      const { note: _m, ...loggedRest } = logged.data;
      assert.deepEqual(rest, loggedRest, `${label}: data other than the note`);
      assert.deepEqual(Object.keys(e.data as object).sort(), Object.keys(logged.data).sort(), `${label}: data's keys`);
    } else {
      assert.deepEqual(e.data, logged.data, `${label}: data`);
    }
  }
});

test("AC35 an agent event keeps its input_tokens, cached_tokens, output_tokens and cost_usd", async () => {
  const { run, out } = await exportFixture();
  for (const label of ["a1", "d1"]) {
    const e = exportedEvents(out, run).find((x) => x.id === hex(label));
    assert.ok(e, `agent event ${label} is not in the export`);
    const data = e.data as Record<string, unknown>;
    assert.equal(data.input_tokens, 48213, `${label}: input_tokens`);
    assert.equal(data.cached_tokens, 12007, `${label}: cached_tokens`);
    assert.equal(data.output_tokens, 6109, `${label}: output_tokens`);
    assert.equal(data.cost_usd, 1.2345, `${label}: cost_usd`);
  }
});

test("AC35 the file ends with a newline and has no blank line", async () => {
  const { run, out } = await exportFixture();
  const text = exported(out, run);
  assert.ok(text.endsWith("\n"), "the export does not end with a newline");
  assert.ok(!text.endsWith("\n\n"), "the export ends with a blank line");
  assert.equal(text.slice(0, -1).split("\n").length, EXPORTED_LABELS.length, "one line per event");
});

test("AC35 lines are written as the synthetic data set's are: non-ASCII text stays as it is, unescaped", async () => {
  const { run, out } = await exportFixture();
  const text = readFileSync(out, "utf8");
  assert.ok(text.includes("naïve café ☕"), `the note's non-ASCII text was not kept as it is\n${showE(run)}`);
  assert.ok(!text.includes("\\u"), "the export escapes characters as \\u");
});
