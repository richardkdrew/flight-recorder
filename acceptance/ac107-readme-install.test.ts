// AC107: `README.md`'s `## Install` section holds `ant auth login` and `ANTHROPIC_API_KEY`, and its first
// `ant auth login` comes before its first `ANTHROPIC_API_KEY`.
// The section is taken from its heading to the next `## ` heading, with runs of whitespace made one space.

import { test } from "node:test";
import assert from "node:assert/strict";

import { collapse, linesOf, readRootFile } from "./front-door-support.ts";

function installSection(): string {
  const lines = linesOf(readRootFile("README.md"));
  const start = lines.findIndex((l) => /^##\s+Install\s*$/.test(l));
  assert.ok(start >= 0, "README.md has no `## Install` heading");
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i]!.startsWith("## ")) {
      end = i;
      break;
    }
  }
  return collapse(lines.slice(start, end).join("\n"));
}

test("AC107 README.md's Install section holds ant auth login and ANTHROPIC_API_KEY, the sign-in first", () => {
  const section = installSection();
  const signIn = section.indexOf("ant auth login");
  const key = section.indexOf("ANTHROPIC_API_KEY");
  assert.ok(signIn >= 0, `README.md's Install section does not hold "ant auth login":\n${section}`);
  assert.ok(key >= 0, `README.md's Install section does not hold "ANTHROPIC_API_KEY":\n${section}`);
  assert.ok(signIn < key, `README.md's Install section has "ANTHROPIC_API_KEY" before its first "ant auth login":\n${section}`);
});
