// AC43 (existing): `data/synthetic/events.jsonl` is byte for byte as it was before this change, and
// `flight seed <file>` still writes exactly its 81 events.
// The hash is of the file at the commit this change started from.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { ROOT, envFor, flight, sha256, show, tempDir } from "./support.ts";

const DATA_SET = join(ROOT, "data", "synthetic", "events.jsonl");
const BEFORE_SHA256 = "0d6a8a55aaa72f7d6c9b9ccc620181e08290cd417c7cfd7cc1f4314db58c476e";

test("AC43 data/synthetic/events.jsonl is byte for byte as it was before this change", () => {
  assert.equal(sha256(DATA_SET), BEFORE_SHA256);
});

test("AC43 flight seed <file> still writes exactly the data set's 81 events", async () => {
  const ids = readFileSync(DATA_SET, "utf8")
    .split("\n")
    .filter((l) => l.trim() !== "")
    .map((l) => String((JSON.parse(l) as { id: unknown }).id));
  assert.equal(ids.length, 81, "the data set has 81 events");
  const dir = tempDir();
  const file = join(dir, "seeded.db");
  const run = await flight(["seed", file], { env: envFor(join(dir, "home"), join(dir, "state")) });
  assert.equal(run.code, 0, show(run));
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = db.prepare("SELECT id FROM events ORDER BY seq").all().map((r) => String(r.id));
    assert.equal(rows.length, 81, "the seeded log holds 81 events");
    assert.deepEqual([...rows].sort(), [...ids].sort(), "the seeded log's events are the data set's");
  } finally {
    db.close();
  }
});
