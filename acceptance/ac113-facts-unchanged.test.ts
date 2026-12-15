// AC113 (existing): on the log of AC60, `delivery_facts` with {} returns the same result, byte for byte, as before this
// change with only `escalation_answers` added just after `escalation_kinds`. This replaces AC83's first test and
// AC110's first test, which read the same fixture, and AC97 (whose test and fixtures/recorded-before.json are gone).
//
// fixtures/counted-facts-before.json is the result before this change with escalation_answers added just after
// escalation_kinds, as the spec's Approach says.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { COUNTED } from "./fixtures/counted.ts";
import { factsFor } from "./counted-support.ts";

const BEFORE = readFileSync(join(import.meta.dirname, "fixtures", "counted-facts-before.json"), "utf8");

test("AC113 on the log of AC60 delivery_facts with {} returns the result from before this change, byte for byte, with only escalation_answers added just after escalation_kinds", async () => {
  const { text } = await factsFor(COUNTED);
  assert.equal(text, BEFORE);
});
