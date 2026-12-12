// AC98: `orc-project.toml` has a `[release]` table holding `command = "make pack-core"` and
// `files = ["dist/core/flight-core-{version}.tgz"]`, and on a copy of the repository whose commit is tagged `v0.7.0`,
// `make pack-core` exits 0, writes the file at that one `files` entry with `{version}` replaced by `0.7.0`, and prints
// `packed ` followed by that same path as a line on stdout.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { linesOf, readRootFile } from "./front-door-support.ts";
import { PACK_LIMIT_MS, git, packCore, repoCopy, show } from "./pack-support.ts";

const LIMIT = { timeout: 2 * PACK_LIMIT_MS };

/** The lines of the `[release]` table: after its header, up to the next `[` header or the end; none if it is missing. */
function releaseTable(text: string): string[] | undefined {
  const lines = linesOf(text);
  const start = lines.findIndex((line) => line.trim() === "[release]");
  if (start === -1) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.trim().startsWith("["));
  return end === -1 ? rest : rest.slice(0, end);
}

/** The value of `key = <value>` in the table's lines, read with JSON.parse; undefined if the key is not there. */
function valueOf(table: readonly string[], key: string): unknown {
  const line = table.find((l) => l.trim().startsWith(`${key} `) || l.trim().startsWith(`${key}=`));
  if (line === undefined) return undefined;
  const raw = line.slice(line.indexOf("=") + 1).trim();
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    assert.fail(`orc-project.toml's [release] ${key} value is not a plain string or array of strings: ${raw}`);
  }
}

test("AC98 orc-project.toml's [release] runs make pack-core and attaches its file, which make pack-core writes and prints on a commit tagged v0.7.0", LIMIT, () => {
  const text = readRootFile("orc-project.toml");
  const table = releaseTable(text);
  assert.ok(table !== undefined, `orc-project.toml has no [release] table; it holds:\n${text}`);
  assert.equal(valueOf(table, "command"), "make pack-core", `[release] command; the table:\n${table.join("\n")}`);
  const files = valueOf(table, "files");
  assert.deepEqual(files, ["dist/core/flight-core-{version}.tgz"], `[release] files; the table:\n${table.join("\n")}`);

  const path = (files as string[])[0]!.replaceAll("{version}", "0.7.0");
  const repo = repoCopy();
  git(repo, "tag", "v0.7.0");
  const ran = packCore(repo);
  assert.equal(ran.code, 0, show("make pack-core", ran));
  assert.ok(existsSync(join(repo, path)), `make pack-core wrote no ${path}\n${show("make pack-core", ran)}`);
  assert.ok(
    ran.stdout.split("\n").some((l) => l.trimEnd() === `packed ${path}`),
    `stdout should have the line "packed ${path}"\n${show("make pack-core", ran)}`,
  );
});
