// AC46: on AC45's log, with a retro reply whose printed cause cites that note, every request `flight retro` and
// `flight propose` send to the model (for `flight propose`, both its retro request and its proposal request)
// holds the note's text as `stuck on [path] (and [path]), wrote [path], mail [email address]; Tide-Tables again,
// and/or flight-recorder`, and holds no `/Users/`, no `/private/`, no `~/` and no `a.b@example.com`.
//
// The retro reply's one cause cites both copies of the note and an event of the other change, so it is printed
// and the proposal request carries the notes it cites.

import { test } from "node:test";
import assert from "node:assert/strict";

import { CAUSE, FILTERED_NOTE, PRIVATE_EVENTS, PROPOSAL_REPLY, RETRO_REPLY } from "./fixtures/private-notes.ts";
import { flightWith, showP, type ProposeRun } from "./propose-support.ts";
import { CAUSES, retroSetup, sectionOf } from "./retro-support.ts";
import type { Request } from "./support.ts";

const FORBIDDEN = ["/Users/", "/private/", "~/", "a.b@example.com"];

/** Every string in the request's JSON body, joined: the system prompt and the messages' text. */
function requestText(request: Request): string {
  const strings: string[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === "string") strings.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value !== null && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(JSON.parse(request.body));
  return strings.join("\n");
}

async function run(command: "retro" | "propose"): Promise<ProposeRun> {
  const { log, env } = retroSetup(PRIVATE_EVENTS);
  const replies = command === "retro" ? [RETRO_REPLY] : [RETRO_REPLY, PROPOSAL_REPLY];
  const result = await flightWith([command, "--log", log], { env, replies, answer: null, gh: "absent" });
  assert.ok(
    sectionOf(result, CAUSES).lines.some((l) => l.includes(CAUSE.text)),
    `the retro should print the cause that cites the note\n${showP(result)}`,
  );
  return result;
}

function assertRequest(result: ProposeRun, index: number, name: string): void {
  const request = result.requests[index];
  assert.ok(request, `flight sent no ${name}\n${showP(result)}`);
  const text = requestText(request);
  assert.ok(text.includes(FILTERED_NOTE), `the ${name} does not hold the note as "${FILTERED_NOTE}"\n${text.slice(0, 4000)}`);
  for (const forbidden of FORBIDDEN) {
    assert.ok(!request.body.includes(forbidden) && !text.includes(forbidden), `the ${name} holds "${forbidden}"\n${text.slice(0, 4000)}`);
  }
}

test("AC46 flight retro's request holds the note as 'stuck on [path] (and [path]), ...' and no /Users/, /private/, ~/ or a.b@example.com", async () => {
  const result = await run("retro");
  assert.equal(result.requests.length, 1, `flight retro should send one request\n${showP(result)}`);
  assertRequest(result, 0, "retro request");
});

test("AC46 flight propose's retro request holds the filtered note and no /Users/, /private/, ~/ or a.b@example.com", async () => {
  const result = await run("propose");
  assertRequest(result, 0, "retro request");
});

test("AC46 flight propose's proposal request holds the filtered note and no /Users/, /private/, ~/ or a.b@example.com", async () => {
  const result = await run("propose");
  assert.equal(result.requests.length, 2, `flight propose should send a retro request and a proposal request\n${showP(result)}`);
  assertRequest(result, 1, "proposal request");
});
