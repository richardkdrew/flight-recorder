// AC36: every line of the export has `"project":"flight-recorder"`, and the file holds no project's full folder
// path from the log and no `/Users/`, `/home/` or `/private/` anywhere, even when the log's friction notes of
// `flight-recorder` hold them.

import { test } from "node:test";
import assert from "node:assert/strict";

import { ALL_PATHS, EXPORT_EVENTS, FR_PATH } from "./fixtures/export.ts";
import { exportSetup, exported, exportedLines, exportTo, showE } from "./export-support.ts";

test('AC36 every line of the export has "project":"flight-recorder"', async () => {
  const { log, out, env } = exportSetup();
  const run = await exportTo(out, log, { env });
  assert.equal(run.code, 0, showE(run));
  const lines = exportedLines(out, run);
  assert.ok(lines.length > 0, "the export is empty");
  for (const line of lines) assert.ok(line.includes('"project":"flight-recorder"'), `a line without "project":"flight-recorder": ${line}`);
});

test("AC36 the export holds no project's full folder path and no /Users/, /home/ or /private/, though its notes in the log do", async () => {
  const notes = EXPORT_EVENTS.filter((e) => e.type === "orc.friction.noted.v1" && e.project?.endsWith("/flight-recorder"))
    .map((e) => String(e.data.note))
    .join("\n");
  for (const s of ["/Users/", "/home/", "/private/", FR_PATH]) assert.ok(notes.includes(s), `fixture: no note of flight-recorder holds ${s}`);
  const { log, out, env } = exportSetup();
  const run = await exportTo(out, log, { env });
  assert.equal(run.code, 0, showE(run));
  const text = exported(out, run);
  for (const s of [...ALL_PATHS, "/Users/", "/home/", "/private/"]) {
    assert.ok(!text.includes(s), `the export holds ${s}`);
  }
});
