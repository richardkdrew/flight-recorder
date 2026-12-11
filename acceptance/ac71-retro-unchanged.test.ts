// AC71 (existing): on the synthetic data set, with the same reply from the model, `flight retro` prints the same
// Markdown, byte for byte, as before this change. fixtures/synthetic-retro.md is what it printed before.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { retroReply } from "./fixtures/replies.ts";
import { retro } from "./retro-support.ts";
import { envFor, flight, show, tempDir } from "./support.ts";

const REPLY = retroReply(
  [
    {
      text: "Changes waited hours on the owner, some of them overnight.",
      // tide-alerts' rules stop, what the owner answered, the friction note about it, and two acceptances.
      cites: [
        "da640d83103eb43bedc8dd972aa6cdca",
        "3db783e8a6f63e9271adb1a7a539c903",
        "2b00fbfddd465d1e8b9d3f19445dc37e",
        "7176e8b04f2fbf046a94c29f897ecad3",
        "ca8f0134badedce13d5029c246066cdd",
      ],
    },
    // Only one change, so the retro drops it.
    { text: "Code review sent tide-alerts back.", cites: ["a11489a37d60fc7b4a75638bed7c40fc"] },
  ],
  [{ text: "dark-mode passed its code review the first time.", cites: ["ca713d7399eb4a81576fb0013e7ca891", "ca8f0134badedce13d5029c246066cdd"] }],
);

test("AC71 on the synthetic data set flight retro prints the same Markdown, byte for byte, as before this change", async () => {
  const dir = tempDir();
  const env = envFor(join(dir, "home"), join(dir, "state"));
  const log = join(dir, "seeded.db");
  const seeded = await flight(["seed", log], { env });
  assert.equal(seeded.code, 0, show(seeded));
  const run = await retro(["--log", log], { env, replies: [REPLY] });
  assert.equal(run.code, 0, show(run));
  assert.equal(run.stdout, readFileSync(join(import.meta.dirname, "fixtures", "synthetic-retro.md"), "utf8"));
});
