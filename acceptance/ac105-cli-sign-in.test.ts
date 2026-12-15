// AC105: With `ANTHROPIC_API_KEY` unset and an `ant auth login` sign-in in the SDK's config folder
// (`$ANTHROPIC_CONFIG_DIR`), `flight ask`, `flight retro`, `flight propose` and `flight prepare` each send every model
// request with the header `Authorization: Bearer <the sign-in's access token>`, and, given the same replies, end with
// the same exit code and stdout as the same run with `ANTHROPIC_API_KEY` set; with `ANTHROPIC_API_KEY` set as well as
// the sign-in, no request carries the sign-in's access token in any header and every request carries the key.

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ACCESS_TOKEN,
  API_KEY,
  COMMANDS,
  command,
  run,
  showS,
  signInConfigDir,
  useConfigDir,
  withoutKey,
} from "./sign-in-support.ts";

for (const name of COMMANDS) {
  test(`AC105 flight ${name} signed in with no ANTHROPIC_API_KEY sends every request with Authorization: Bearer <access token> and ends as the run with the key does; with both, the key is sent and the token never`, async () => {
    const c = command(name);
    useConfigDir(signInConfigDir());

    // Signed in, no key.
    c.reset();
    const signedIn = await run(c.argv, { env: withoutKey(c.env), replies: c.replies, ...(c.answer ? { answer: c.answer } : {}) });
    assert.ok(signedIn.modelRequests > 0, `signed in with no key, flight ${name} sent no model request\n${showS(signedIn)}`);
    for (const [i, sent] of signedIn.sent.entries()) {
      assert.equal(
        sent.headers.authorization,
        `Bearer ${ACCESS_TOKEN}`,
        `signed in with no key, request ${String(i + 1)} does not carry Authorization: Bearer <the sign-in's access token>\n${showS(signedIn)}`,
      );
    }

    // The same run with the key set as well as the sign-in.
    c.reset();
    const keyed = await run(c.argv, { env: c.env, replies: c.replies, ...(c.answer ? { answer: c.answer } : {}) });
    assert.ok(keyed.modelRequests > 0, `with the key, flight ${name} sent no model request\n${showS(keyed)}`);
    for (const [i, sent] of keyed.sent.entries()) {
      const values = Object.values(sent.headers);
      assert.ok(
        !values.some((v) => v.includes(ACCESS_TOKEN)),
        `with the key and the sign-in, request ${String(i + 1)} carries the sign-in's access token\n${showS(keyed)}`,
      );
      assert.ok(
        values.some((v) => v.includes(API_KEY)),
        `with the key and the sign-in, request ${String(i + 1)} does not carry the key\n${showS(keyed)}`,
      );
    }

    assert.equal(
      signedIn.code,
      keyed.code,
      `signed in, flight ${name} exits ${String(signedIn.code)}; with the key, ${String(keyed.code)}\n--- signed in ---\n${showS(signedIn)}\n--- with the key ---\n${showS(keyed)}`,
    );
    assert.equal(
      signedIn.stdout,
      keyed.stdout,
      `signed in, flight ${name}'s stdout differs from the run with the key\n--- signed in ---\n${showS(signedIn)}\n--- with the key ---\n${showS(keyed)}`,
    );
  });
}
