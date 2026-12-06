// AC57 (existing): `flight seed <file>` still writes a log holding exactly the 81 events of
// data/synthetic/events.jsonl, with the columns and the two indexes in docs/ARCHITECTURE.md, and still exits 1
// and leaves the file's bytes unchanged when <file> already exists.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { ROOT, envFor, flight, sha256, show, tempDir } from "./support.ts";

const DATA_SET = join(ROOT, "data", "synthetic", "events.jsonl");

type Line = Record<string, unknown> & { id: string; data: unknown };

function dataSetLines(): Line[] {
  return readFileSync(DATA_SET, "utf8")
    .split("\n")
    .filter((l) => l.trim() !== "")
    .map((l) => JSON.parse(l) as Line);
}

async function seeded(): Promise<string> {
  const dir = tempDir();
  const file = join(dir, "seeded.db");
  const run = await flight(["seed", file], { env: envFor(join(dir, "home"), join(dir, "state")) });
  assert.equal(run.code, 0, show(run));
  assert.ok(existsSync(file), `flight seed wrote no file at ${file}`);
  return file;
}

test("AC57 flight seed still writes exactly the 81 events of data/synthetic/events.jsonl", async () => {
  const lines = dataSetLines();
  assert.equal(lines.length, 81, "data/synthetic/events.jsonl should hold 81 events");
  const file = await seeded();
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = db.prepare("SELECT id, time, type, project, change, delivery, source, data FROM events ORDER BY seq").all();
    assert.equal(rows.length, 81, "the log should hold 81 rows");
    rows.forEach((row, i) => {
      const line = lines[i]!;
      assert.equal(row.id, line.id, `row ${i + 1} should be the data set's line ${i + 1}`);
      for (const key of ["time", "type", "project", "change", "delivery", "source"]) {
        assert.equal(row[key] ?? null, line[key] ?? null, `event ${line.id}: ${key}`);
      }
      assert.deepEqual(JSON.parse(String(row.data)), line.data, `event ${line.id}: data`);
    });
  } finally {
    db.close();
  }
});

test("AC57 flight seed still writes the columns and the two indexes, on (project, change) and on type", async () => {
  const file = await seeded();
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const columns = db.prepare("PRAGMA table_info(events)").all().map((c) => [c.name, String(c.type).toUpperCase(), Number(c.notnull), Number(c.pk)]);
    assert.deepEqual(columns, [
      ["seq", "INTEGER", 0, 1],
      ["id", "TEXT", 1, 0],
      ["time", "TEXT", 1, 0],
      ["type", "TEXT", 1, 0],
      ["project", "TEXT", 0, 0],
      ["change", "TEXT", 0, 0],
      ["delivery", "TEXT", 0, 0],
      ["source", "TEXT", 1, 0],
      ["data", "TEXT", 1, 0],
    ]);
    const table = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'events'").get();
    assert.match(String(table?.sql), /seq\s+INTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT/i);
    assert.match(String(table?.sql), /id\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i);
    const created = db
      .prepare("PRAGMA index_list(events)")
      .all()
      .filter((index) => index.origin === "c")
      .map((index) => db.prepare(`PRAGMA index_info(${JSON.stringify(String(index.name))})`).all().map((c) => String(c.name)).join(","))
      .sort();
    assert.deepEqual(created, ["project,change", "type"], "the log should have exactly the two indexes");
  } finally {
    db.close();
  }
});

test("AC57 flight seed still exits 1 and leaves the bytes of a file that exists unchanged", async () => {
  const dir = tempDir();
  const file = join(dir, "existing.db");
  writeFileSync(file, "an existing file, which must keep its bytes\n");
  const before = sha256(file);
  const run = await flight(["seed", file], { env: envFor(join(dir, "home"), join(dir, "state")) });
  assert.equal(run.code, 1, show(run));
  assert.equal(sha256(file), before, "the existing file's bytes changed");

  const log = await seeded();
  const logBefore = sha256(log);
  const again = await flight(["seed", log], { env: envFor(join(dir, "home"), join(dir, "state")) });
  assert.equal(again.code, 1, show(again));
  assert.equal(sha256(log), logBefore, "the seeded log's bytes changed");
});
