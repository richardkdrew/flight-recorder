// AC106: With `ANTHROPIC_API_KEY` unset and no sign-in (an empty `$ANTHROPIC_CONFIG_DIR`), `flight ask`,
// `flight retro` and `flight propose` on a log that opens, and `flight prepare` on a good data set, each send no
// request, exit 1, print nothing on stdout and print the stderr line `flight: ANTHROPIC_API_KEY is not set and there
// is no Anthropic CLI sign-in; set ANTHROPIC_API_KEY or run ant auth login`; `flight prepare` also leaves a file
// already at <file> with its bytes, and creates none.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";

import { sha256 } from "./support.ts";
import {
  COMMANDS,
  NO_CREDENTIAL_LINE,
  command,
  emptyConfigDir,
  run,
  showS,
  useConfigDir,
  withoutKey,
  type SignInRun,
} from "./sign-in-support.ts";

function assertRefused(name: string, r: SignInRun): void {
  assert.equal(r.sent.length, 0, `flight ${name} sent a request\n${showS(r)}`);
  assert.equal(r.code, 1, showS(r));
  assert.equal(r.stdout, "", `flight ${name} printed on stdout\n${showS(r)}`);
  assert.ok(r.stderr.split("\n").includes(NO_CREDENTIAL_LINE), `stderr has no line "${NO_CREDENTIAL_LINE}"\n${showS(r)}`);
}

for (const name of COMMANDS) {
  test(`AC106 flight ${name} with no ANTHROPIC_API_KEY and no sign-in sends nothing, exits 1, prints nothing on stdout and says to set the key or run ant auth login`, async () => {
    const c = command(name);
    useConfigDir(emptyConfigDir());
    const r = await run(c.argv, { env: withoutKey(c.env), replies: c.replies, ...(c.answer ? { answer: c.answer } : {}) });
    assertRefused(name, r);
    if (c.out !== undefined) assert.ok(!existsSync(c.out), `flight prepare created a file at <file>\n${showS(r)}`);
  });
}

test("AC106 flight prepare with no ANTHROPIC_API_KEY and no sign-in leaves a file already at <file> with its bytes", async () => {
  const c = command("prepare");
  useConfigDir(emptyConfigDir());
  writeFileSync(c.out!, '{"an": "earlier prepared file, which must keep its bytes"}\n');
  const before = sha256(c.out!);
  const r = await run(c.argv, { env: withoutKey(c.env), replies: c.replies });
  assertRefused("prepare", r);
  assert.equal(sha256(c.out!), before, `the file already at <file> changed\n${showS(r)}`);
});
