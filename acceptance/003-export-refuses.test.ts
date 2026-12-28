// Outcome 003, criterion 8, which must still hold: on either log, `flight export` refuses a <file> that is the log or one
// of its files, writes nothing and leaves nothing beside the file when it fails, and never changes the log.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, linkSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";

import type { Event } from "./fixtures/events.ts";
import { EXPORT_EVENTS, NO_FR_EVENTS } from "./fixtures/export.ts";
import { EXPORT_LOG, LATE, LEFT_OUT, PUBLISHED } from "./fixtures/factory-export.ts";
import { exportSetup, exportTo, flightExport, showE, type ExportRun } from "./export-support.ts";
import { factoryPlace } from "./factory-export-support.ts";
import { entriesUnder } from "./prepare-support.ts";
import { sha256 } from "./support.ts";

const LOGS: readonly { readonly name: string; readonly events: readonly Event[]; readonly bad: string; readonly none: readonly Event[] }[] = [
  { name: "a factory log", events: EXPORT_LOG, bad: LATE.id, none: LEFT_OUT.filter((e) => e.project !== PUBLISHED) },
  { name: "a log of orc's", events: EXPORT_EVENTS, bad: EXPORT_EVENTS.find((e) => e.project?.endsWith("/flight-recorder"))!.id, none: NO_FR_EVENTS },
];

const NAMINGS: readonly { readonly name: string; readonly of: (target: string, dir: string) => string }[] = [
  { name: "its path", of: (target) => target },
  {
    name: "a hard link to it",
    of: (target, dir) => {
      linkSync(target, join(dir, "hard-link"));
      return join(dir, "hard-link");
    },
  },
  {
    name: "a symbolic link to it",
    of: (target, dir) => {
      symlinkSync(target, join(dir, "symbolic-link"));
      return join(dir, "symbolic-link");
    },
  },
];

const EARLIER = '{"an":"earlier export, which must keep its bytes"}\n';

for (const { name, events, bad, none } of LOGS) {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    test(`003.8 on ${name}, flight export refuses a <file> that is the log${suffix === "" ? "" : `'s ${suffix} file`}, by its path or a link, and leaves it as it was`, async () => {
      for (const naming of NAMINGS) {
        const { dir, log, env } = exportSetup(events);
        const target = `${log}${suffix}`;
        if (suffix !== "") writeFileSync(target, `the log's ${suffix} file\n`);
        const file = naming.of(target, dir);
        const before = sha256(target);
        const run = await exportTo(file, log, { env });
        assert.equal(run.code, 1, `${naming.name}\n${showE(run)}`);
        assert.ok(run.stderr.includes("is the event log or one of its files"), `${naming.name}\n${showE(run)}`);
        assert.equal(sha256(target), before, `${naming.name}: the log's file changed`);
        assert.equal(sha256(file), before, `${naming.name}: the file at <file> changed`);
      }
    });
  }

  test(`003.8 on ${name}, flight export never changes the log`, async () => {
    const { log, out, env } = exportSetup(events);
    const before = sha256(log);
    const run = await exportTo(out, log, { env });
    assert.equal(run.code, 0, showE(run));
    assert.ok(existsSync(out), showE(run));
    assert.equal(sha256(log), before, "the log's bytes changed");
  });

  /** What makes the export fail: a log it cannot export, or a <file> it cannot write. */
  const FAILURES: readonly { readonly name: string; readonly events: readonly Event[]; readonly prepare?: (log: string) => void; readonly out?: (dir: string) => string }[] = [
    { name: "the log holds no event of flight-recorder", events: none },
    {
      name: "one of its events has data that is not JSON",
      events,
      prepare: (log) => {
        const db = new DatabaseSync(log);
        assert.equal(db.prepare("UPDATE events SET data = '{not json' WHERE id = ?").run(bad).changes, 1, "fixture: no such event");
        db.close();
      },
    },
    { name: "<file>'s folder does not exist", events, out: (dir) => join(dir, "published", "missing", "events.jsonl") },
    {
      name: "<file> is a folder that is not empty",
      events,
      out: (dir) => {
        mkdirSync(join(dir, "published", "full"));
        writeFileSync(join(dir, "published", "full", "kept.txt"), "kept\n");
        return join(dir, "published", "full");
      },
    },
  ];

  for (const failure of FAILURES) {
    test(`003.8 on ${name}, when ${failure.name}, flight export exits 1, writes nothing, leaves nothing beside <file> and keeps the log and an earlier file`, async () => {
      const { dir, log, out, env } = exportSetup(failure.events);
      failure.prepare?.(log);
      writeFileSync(out, EARLIER);
      const file = failure.out?.(dir) ?? out;
      const [logBefore, earlier, beside] = [sha256(log), sha256(out), entriesUnder(dirname(out))];
      const run: ExportRun = await exportTo(file, log, { env });
      assert.equal(run.code, 1, showE(run));
      assert.notEqual(run.stderr, "", "it does not say why");
      assert.deepEqual(entriesUnder(dirname(out)), beside, `it left something\n${showE(run)}`);
      assert.equal(sha256(out), earlier, "the earlier file changed");
      assert.equal(sha256(log), logBefore, "the log's bytes changed");
    });
  }
}

test("003.8 flight export with no --log, given the factory's own log as <file>, exits 1 and leaves it as it was", async () => {
  const { log, env } = factoryPlace(EXPORT_LOG);
  const before = sha256(log);
  const beside = entriesUnder(dirname(log));
  const run = await flightExport(["export", log], { env });
  assert.equal(run.code, 1, showE(run));
  assert.equal(sha256(log), before, "the log changed");
  assert.deepEqual(entriesUnder(dirname(log)), beside, "it left something beside the log");
});
