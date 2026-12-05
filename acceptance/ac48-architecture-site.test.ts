// AC48: `docs/ARCHITECTURE.md` no longer contains `apps/web`, and its `## Parts` section says the public site
// lives in its own repository, `flight-recorder-site`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT } from "./support.ts";

const architecture = (): string => readFileSync(join(ROOT, "docs", "ARCHITECTURE.md"), "utf8");

/** The lines from `## Parts` up to the next `## ` heading. */
function parts(text: string): string {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^##\s+Parts\s*$/.test(l));
  assert.ok(start >= 0, "docs/ARCHITECTURE.md has no '## Parts' section");
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n");
}

test("AC48 docs/ARCHITECTURE.md no longer contains apps/web", () => {
  assert.ok(!architecture().includes("apps/web"), "docs/ARCHITECTURE.md still contains apps/web");
});

test("AC48 the Parts section says the public site lives in its own repository, flight-recorder-site", () => {
  const section = parts(architecture());
  const item = section.split("\n").find((l) => /public site/i.test(l));
  assert.ok(item, `the Parts section has no line about the public site:\n${section}`);
  assert.ok(item.includes("its own repository"), `the public site's line does not say it lives in its own repository: ${item}`);
  assert.ok(item.includes("`flight-recorder-site`"), `the public site's line does not name \`flight-recorder-site\`: ${item}`);
});
