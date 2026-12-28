// Outcome 003, criterion 4: SAFE_TEXT and NEVER_PUBLISHED (fixtures/factory-export.ts) pin which text of a factory event
// leaves the filter as it is, and which field is never published. Naming one more field as safe, adding a type, or naming
// one fewer field as never published fails these tests, for the export and for what the retro sends the model alike.
//
// A field or a type the catalogue names is written somewhere in the core's source, so each test gives an event every word
// the source holds as a field of its data, each with a path for its text, and looks at which of them come out unfiltered.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { NEVER_PUBLISHED, probeLog, SAFE_TEXT } from "./fixtures/factory-export.ts";
import { dataById, exportByDefault, factoryPlace, sentByRetro } from "./factory-export-support.ts";
import { ROOT } from "./support.ts";

const CORE = join(ROOT, "packages", "core", "src");
const SOURCE = (readdirSync(CORE, { recursive: true }) as string[])
  .filter((f) => /\.(?:ts|json)$/.test(f))
  .map((f) => readFileSync(join(CORE, f), "utf8"))
  .join("\n");

const FIELDS = [...new Set([...(SOURCE.match(/[A-Za-z_][\w-]*/g) ?? []), ...Object.values(SAFE_TEXT).flat(), "title", "issue", "command", "comment"])];
const TYPES = [...new Set([...(SOURCE.match(/factory\.[a-z_]+\.[a-z_]+\.v\d+/g) ?? []), ...Object.keys(SAFE_TEXT)])];

/** An eval's events are never exported, so one of this type may be left out whatever project it names. */
const EVAL = "factory.eval.finished.v2";
const PATH = "~/x";

/** The fields of `data` whose text is as logged, and those that are not there; every other one must be filtered. */
function fieldsOf(data: unknown, where: string): { unfiltered: string[]; missing: string[] } {
  assert.ok(data !== null && typeof data === "object", `${where}: no data`);
  const held = new Map(Object.entries(data));
  const other = FIELDS.filter((f) => held.has(f) && held.get(f) !== PATH && held.get(f) !== "[path]");
  assert.deepEqual(other, [], `${where}: these fields hold neither the path nor [path]`);
  return { unfiltered: FIELDS.filter((f) => held.get(f) === PATH).sort(), missing: FIELDS.filter((f) => !held.has(f)).sort() };
}

for (const [type, safe] of Object.entries(SAFE_TEXT)) {
  test(`003.4 of ${type}, only ${safe.join(", ")} are unfiltered, in what flight export writes and in what flight retro sends the model`, async () => {
    const { log, ids } = probeLog([{ type, data: Object.fromEntries(FIELDS.map((f) => [f, PATH])) }]);
    const place = factoryPlace(log);
    const written = dataById((await exportByDefault(place)).lines).get(ids[0]!);
    if (written !== undefined || type !== EVAL) {
      assert.deepEqual(fieldsOf(written, "flight export"), { unfiltered: [...safe].sort(), missing: [...(NEVER_PUBLISHED[type] ?? [])] }, "flight export");
    }
    assert.deepEqual(fieldsOf((await sentByRetro(place)).get(ids[0]!), "flight retro"), { unfiltered: [...safe].sort(), missing: [] }, "flight retro");
  });
}

test("003.4 the types flight export writes and flight retro sends the model are the pinned ones, and no other type the core names", async () => {
  const { log, ids } = probeLog(TYPES.map((type) => ({ type, data: { comment: PATH } })));
  const place = factoryPlace(log);
  const written = dataById((await exportByDefault(place)).lines);
  const sent = await sentByRetro(place);
  const pinned = Object.keys(SAFE_TEXT).sort();
  const among = (held: ReadonlyMap<string, unknown>): string[] => TYPES.filter((_, i) => held.has(ids[i]!)).sort();
  assert.deepEqual(among(sent), pinned, "flight retro");
  assert.deepEqual([...new Set([...among(written), EVAL])].sort(), pinned, "flight export");
});
