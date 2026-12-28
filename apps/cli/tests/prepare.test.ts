// The prepared answers (ADR 0010): reading a published data set into an in-memory log, `prepareAnswers` and its
// links on the timeline, and what `flight prepare` checks, prints and writes.

import { createHash } from "node:crypto";
import {
  existsSync,
  linkSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import * as z from "zod";

import {
  ask,
  ASK_PROMPT_URL,
  prepareAnswers,
  RETRO_REPLY_JSON_SCHEMA,
  sortKeys,
  SUGGESTED_QUESTIONS,
  type PrepareDeps,
} from "@flight/core";

import { isSameFile } from "../src/cli.ts";
import { linesOf, openDataSet, parseLine } from "../src/data-set.ts";
import { anthropicRunner } from "../src/model.ts";
import {
  API_KEY,
  flight,
  hex32,
  IS_ROOT,
  pathInLockedDir,
  pathThroughFile,
  tempDir,
} from "./harness.ts";
import {
  answerCall,
  finalReply,
  HANG,
  message,
  replay,
  toolResults,
  toolUse,
} from "./replay.ts";

const D1 = hex32("d1");
const D2 = hex32("d2");
const PR = "https://github.com/richardkdrew/flight-recorder/pull/";
const ACCEPTED = { decision: "accepted" };

function line(
  id: string,
  time: string,
  delivery: string | null,
  type = "orc.command.finished.v1",
  data: Record<string, unknown> = { command: "build" },
): Record<string, unknown> {
  return {
    change: delivery === null ? null : `change-${delivery.slice(0, 2)}`,
    data,
    delivery,
    id: hex32(id),
    project: "flight-recorder",
    pull_request: delivery === null ? null : `${PR}1`,
    source: "orc@" + "1".repeat(40),
    time: `2026-11-01T${time}:00+00:00`,
    type,
  };
}

// D1's earliest event is its second line (a2); D2's two earliest share a time, so the earlier line (b1) wins.
const LINES = [
  line("a1", "10:00", D1),
  line("a2", "09:00", D1),
  line("a3", "11:00", D1, "orc.owner.decided.v1", ACCEPTED),
  line("b1", "12:00", D2),
  line("b2", "12:00", D2),
  line("b3", "13:00", D2, "orc.owner.decided.v1", ACCEPTED),
  line("c1", "14:00", null, "orc.friction.noted.v1", { note: "slow" }),
];

const jsonl = (lines: readonly Record<string, unknown>[]): string =>
  lines.map((l) => JSON.stringify(l)).join("\n") + "\n";

function writeDataSet(text: string): string {
  const path = join(tempDir(), "events.jsonl");
  writeFileSync(path, text);
  return path;
}

const answer = (text: string, cites: string[]) =>
  finalReply({ kind: "answer", text, cites });
const notEnough = (needs: string) =>
  finalReply({ kind: "not_enough_data", needs });
const retroReply = finalReply({
  kind: "retro",
  causes: [{ text: "builds waited", cites: [hex32("a1"), D2] }],
  went_well: [{ text: "accepted first time", cites: [D1] }],
});

/** A full run's replies: the first question answers citing both deliveries, the rest have not enough data. */
const FULL = [
  toolUse("list_deliveries", {}),
  toolUse("read_delivery", { delivery: D2 }),
  answer("two deliveries", [D1, hex32("b2"), D2]),
  ...SUGGESTED_QUESTIONS.slice(1).map((_, i) =>
    notEnough(`needs ${String(i)}`),
  ),
  retroReply,
];

describe("reading a published data set", () => {
  test("lines are split on newlines, dropping only the empty text after a final newline", () => {
    expect(linesOf("")).toEqual([]);
    expect(linesOf("a\nb\n")).toEqual(["a", "b"]);
    expect(linesOf("a\nb")).toEqual(["a", "b"]);
    expect(linesOf("a\n\n")).toEqual(["a", ""]);
    expect(linesOf("\n")).toEqual([""]);
  });

  test("a line must be a strict published event of flight-recorder", () => {
    const good = JSON.stringify(LINES[0]);
    expect(parseLine(good)?.id).toBe(hex32("a1"));
    expect(parseLine("  ")).toBeNull();
    expect(parseLine("{")).toBeNull();
    expect(parseLine(JSON.stringify({ ...LINES[0], seq: 1 }))).toBeNull();
    expect(
      parseLine(JSON.stringify({ ...LINES[0], project: "tide-tables" })),
    ).toBeNull();
    expect(
      parseLine(
        JSON.stringify({
          ...LINES[0],
          pull_request: "https://github.com/x/y/pull/1",
        }),
      ),
    ).toBeNull();
    const { pull_request: _pr, ...withoutPr } = LINES[0] ?? {};
    expect(parseLine(JSON.stringify(withoutPr))).toBeNull();
  });

  test("a line of the factory's has its own type, delivery and source, and one of orc's keeps orc's", () => {
    const factorys = {
      ...LINES[0],
      type: "factory.outcome.status_changed.v1",
      delivery: "001-x",
      source: "/factory",
    };
    expect(parseLine(JSON.stringify(factorys))?.delivery).toBe("001-x");
    for (const wrong of [
      { type: "orc.owner.decided.v1" },
      { type: "factory.no-version" },
      { project: "tide-tables" },
      { seq: 1 },
    ]) {
      expect(parseLine(JSON.stringify({ ...factorys, ...wrong }))).toBeNull();
    }
  });

  test("it loads the events in file order into a read-only log, without pull_request, with the bytes' hash", async () => {
    const text = jsonl(LINES);
    const opened = openDataSet(writeDataSet(text));
    if (!opened.ok) throw new Error(opened.error.kind);
    try {
      expect(opened.value.events).toBe(LINES.length);
      expect(opened.value.sha256).toBe(
        createHash("sha256").update(text).digest("hex"),
      );
      const rows = await opened.value.log.reader.all(
        "SELECT * FROM events ORDER BY seq",
        [],
      );
      expect(rows.map((r) => r["id"])).toEqual(LINES.map((l) => l["id"]));
      expect(Object.keys(rows[0] ?? {})).not.toContain("pull_request");
      await expect(
        opened.value.log.reader.all("DELETE FROM events", []),
      ).rejects.toThrow();
    } finally {
      opened.value.log.close();
    }
  });

  test("it reports a missing file, an empty one, and the first bad line, counting from 1", () => {
    expect(openDataSet(join(tempDir(), "none.jsonl"))).toEqual({
      ok: false,
      error: { kind: "missing" },
    });
    expect(openDataSet(writeDataSet(""))).toEqual({
      ok: false,
      error: { kind: "empty" },
    });
    const repeated = jsonl([...LINES, { ...LINES[6], id: hex32("a2") }]);
    expect(openDataSet(writeDataSet(repeated))).toEqual({
      ok: false,
      error: { kind: "bad_line", line: LINES.length + 1 },
    });
    expect(openDataSet(writeDataSet(`${jsonl(LINES)}\n`))).toEqual({
      ok: false,
      error: { kind: "bad_line", line: LINES.length + 1 },
    });
  });
});

describe("prepareAnswers", () => {
  function deps(responses: Record<string, unknown>[]) {
    const opened = openDataSet(writeDataSet(jsonl(LINES)));
    if (!opened.ok) throw new Error(opened.error.kind);
    const model = replay(responses);
    const d: PrepareDeps = {
      log: opened.value.log.reader,
      model: anthropicRunner(API_KEY, model.fetch),
      askPrompt: "ask prompt",
      retroPrompt: "retro prompt",
      clock: () => 0,
    };
    const { log } = opened.value;
    return {
      d,
      sent: model.sent,
      close: () => {
        log.close();
      },
    };
  }

  test("it links an event id to itself and a delivery id to its earliest event, by time then line", async () => {
    const { d, close } = deps(FULL);
    try {
      const result = await prepareAnswers(d, { events: 7, sha256: "abc" });
      if (!result.ok) throw new Error(result.error.kind);
      const { prepared, records } = result.value;
      expect(prepared.answers[0]).toEqual({
        kind: "answer",
        question: SUGGESTED_QUESTIONS[0],
        text: "two deliveries",
        cites: [
          { id: D1, href: `/timeline/#${hex32("a2")}` },
          { id: hex32("b2"), href: `/timeline/#${hex32("b2")}` },
          { id: D2, href: `/timeline/#${hex32("b1")}` },
        ],
      });
      expect(prepared.answers[1]).toEqual({
        kind: "not_enough_data",
        question: SUGGESTED_QUESTIONS[1],
        needs: "needs 0",
      });
      if (prepared.retro.kind !== "retro") throw new Error("not a retro");
      expect(prepared.retro.causes[0]?.cites).toEqual([
        { id: hex32("a1"), href: `/timeline/#${hex32("a1")}` },
        { id: D2, href: `/timeline/#${hex32("b1")}` },
      ]);
      expect(prepared.retro.wentWell[0]?.cites).toEqual([
        { id: D1, href: `/timeline/#${hex32("a2")}` },
      ]);
      expect(prepared.retro).not.toHaveProperty("record");
      expect(prepared.dataSet).toEqual({ events: 7, sha256: "abc" });
      expect(prepared.prompts.ask).toBe(
        createHash("sha256").update("ask prompt").digest("hex"),
      );
      expect(records).toHaveLength(SUGGESTED_QUESTIONS.length + 1);
    } finally {
      close();
    }
  });

  test("a question failing again on its one retry stops the run, with the records before it and the failed attempt's", async () => {
    const { d, sent, close } = deps([
      notEnough("first"),
      finalReply("not json"),
      finalReply("still not json"),
      notEnough("never sent"),
    ]);
    try {
      const result = await prepareAnswers(d, { events: 7, sha256: "abc" });
      expect(result.ok).toBe(false);
      if (result.ok || result.error.kind !== "question") return;
      expect(result.error.question).toBe(SUGGESTED_QUESTIONS[1]);
      expect(result.error.failure.kind).toBe("bad_reply");
      if (result.error.failure.kind === "bad_reply") {
        expect(result.error.failure.text).toBe("still not json");
      }
      expect(result.error.records.map((r) => r.outcome)).toEqual([
        "not_enough_data",
        "bad_reply",
      ]);
      expect(sent).toHaveLength(3);
    } finally {
      close();
    }
  });

  test("a withheld answer is asked once more, and a retry that passes is written", async () => {
    const { d, sent, close } = deps([answer("cites nothing", []), ...FULL]);
    try {
      const result = await prepareAnswers(d, { events: 7, sha256: "abc" });
      if (!result.ok) throw new Error(result.error.kind);
      expect(result.value.prepared.answers[0]).toMatchObject({
        kind: "answer",
        text: "two deliveries",
      });
      expect(result.value.records.map((r) => r.outcome)[0]).toBe("withheld");
      expect(result.value.records).toHaveLength(SUGGESTED_QUESTIONS.length + 2);
      expect(sent).toHaveLength(FULL.length + 1);
    } finally {
      close();
    }
  });

  test("a failure other than withheld or a bad reply is not tried again", async () => {
    const { d, sent, close } = deps([
      toolUse("list_deliveries", {}),
      toolUse("list_deliveries", {}),
      ...FULL,
    ]);
    try {
      const result = await prepareAnswers(
        { ...d, limits: { modelCalls: 2 } },
        { events: 7, sha256: "abc" },
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.failure.kind).toBe("call_cap");
      expect(result.error.records).toEqual([]);
      expect(sent).toHaveLength(2);
    } finally {
      close();
    }
  });

  test("a retro whose reply is not in the expected form is run once more", async () => {
    const { d, sent, close } = deps([
      ...FULL.slice(0, -1),
      finalReply("not json"),
      retroReply,
    ]);
    try {
      const result = await prepareAnswers(d, { events: 7, sha256: "abc" });
      if (!result.ok) throw new Error(result.error.kind);
      expect(result.value.prepared.retro.kind).toBe("retro");
      expect(result.value.records.map((r) => r.outcome).slice(-2)).toEqual([
        "bad_reply",
        "retro",
      ]);
      expect(sent).toHaveLength(FULL.length + 1);
    } finally {
      close();
    }
  });
});

describe("flight prepare", () => {
  test("it writes the sorted, two-space indented file and prints the summary", async () => {
    const dataSet = writeDataSet(jsonl(LINES));
    const out = join(tempDir(), "prepared.json");
    const run = await flight(["prepare", dataSet, out], FULL);
    expect(run.stderr).not.toContain("could not prepare");
    expect(run.code).toBe(0);
    const text = readFileSync(out, "utf8");
    expect(text).toBe(
      `${JSON.stringify(sortKeys(JSON.parse(text)), null, 2)}\n`,
    );
    expect(run.stdout).toBe(
      `prepared ${String(SUGGESTED_QUESTIONS.length)} answers and the retro from ${String(LINES.length)} events of ${dataSet} into ${out}\n` +
        "nothing is published: read it, then copy it to the site's repository yourself\n",
    );
    expect(
      run.stderr.split("\n").filter((l) => l.startsWith("flight: model=")),
    ).toHaveLength(SUGGESTED_QUESTIONS.length + 1);
  });

  test("a failing retro writes nothing and says so after its record lines", async () => {
    const dataSet = writeDataSet(jsonl(LINES));
    const dir = tempDir();
    const out = join(dir, "prepared.json");
    const run = await flight(
      ["prepare", dataSet, out],
      [...FULL.slice(0, -1), finalReply("not json"), finalReply("not json")],
    );
    expect(run.code).toBe(1);
    const lines = run.stderr.split("\n");
    const at = lines.indexOf("could not prepare: the retro");
    // The questions' record lines, then the first attempt's.
    expect(at).toBe(SUGGESTED_QUESTIONS.length + 1);
    expect(lines[at - 1]).toMatch(/outcome=bad_reply$/);
    expect(lines[at + 1]).toBe(
      "stopped: the model's reply was not in the expected form",
    );
    expect(lines.slice(at + 2, at + 5)).toEqual([
      "--- the model's reply (stop_reason: end_turn) ---",
      "not json",
      "--- end of the model's reply ---",
    ]);
    expect(readdirSync(dir)).toEqual([]);
  });

  test("a question's rejected reply is printed after flight ask's line, so the cause can be seen", async () => {
    const dataSet = writeDataSet(jsonl(LINES));
    const out = join(tempDir(), "prepared.json");
    const reply = '```json\n{"kind":"not_enough_data","needs":"x"}\n```';
    const run = await flight(
      ["prepare", dataSet, out],
      [notEnough("first"), finalReply(reply), finalReply(reply)],
    );
    expect(run.code).toBe(1);
    const lines = run.stderr.split("\n");
    const at = lines.indexOf(`could not prepare: "${SUGGESTED_QUESTIONS[1]}"`);
    expect(at).toBeGreaterThan(0);
    expect(lines.slice(at + 1, at + 12)).toEqual([
      "stopped: the model's reply was not in the expected form",
      "--- the model's calls (1) ---",
      "call 1 text: ```json",
      '{"kind":"not_enough_data","needs":"x"}',
      "```",
      "--- end of the model's calls ---",
      "--- the model's reply (stop_reason: end_turn) ---",
      "```json",
      '{"kind":"not_enough_data","needs":"x"}',
      "```",
      "--- end of the model's reply ---",
    ]);
    expect(lines[at + 12]).toMatch(/^flight: model=.* outcome=bad_reply$/);
    expect(existsSync(out)).toBe(false);
  });

  test("a question that reaches its cap prints each call's tools and inputs, though stderr is no terminal", async () => {
    const dataSet = writeDataSet(jsonl(LINES));
    const out = join(tempDir(), "prepared.json");
    const run = await flight(
      ["prepare", dataSet, out],
      [toolUse("describe_log", {}), toolUse("list_deliveries", { limit: 3 })],
      { limits: { modelCalls: 2 } },
    );
    expect(run.code).toBe(1);
    const lines = run.stderr.split("\n");
    const at = lines.indexOf(`could not prepare: "${SUGGESTED_QUESTIONS[0]}"`);
    expect(lines.slice(at + 1, at + 6)).toEqual([
      "stopped: reached the limit of 2 model calls for one question",
      "--- the model's calls (2) ---",
      "call 1: describe_log {}",
      'call 2: list_deliveries {"limit":3}',
      "--- end of the model's calls ---",
    ]);
    expect(lines[at + 6]).toMatch(/^flight: model=.* outcome=call_cap$/);
  });

  test("Ctrl-C after a question is done prints only 'stopped: cancelled': no record lines, no step, no file", async () => {
    const dataSet = writeDataSet(jsonl(LINES));
    const dir = tempDir();
    const out = join(dir, "prepared.json");
    const cancel = new AbortController();
    const running = flight(
      ["prepare", dataSet, out],
      [notEnough("first"), toolUse("describe_log", {}), HANG],
      { signal: cancel.signal },
    );
    setTimeout(() => {
      cancel.abort();
    }, 50);
    const run = await running;
    expect(run.code).toBe(130);
    expect(run.stderr).toBe("stopped: cancelled\n");
    expect(run.stdout).toBe("");
    expect(run.sent).toHaveLength(3);
    expect(readdirSync(dir)).toEqual([]);
  });

  test("every request offers the answer tool and no output_config or tool_choice; the retro's offers only it, its input the retro reply", async () => {
    const dataSet = writeDataSet(jsonl(LINES));
    const run = await flight(
      ["prepare", dataSet, join(tempDir(), "prepared.json")],
      FULL,
    );
    expect(run.code).toBe(0);
    for (const r of run.sent) {
      expect(r.body).not.toHaveProperty("output_config");
      // The model refuses a forced tool: tool_choice "tool" and "any" are not supported for it.
      expect(r.body).not.toHaveProperty("tool_choice");
    }
    const tools = run.sent.map((r) =>
      z
        .array(z.looseObject({ name: z.string(), input_schema: z.unknown() }))
        .optional()
        .parse(r.body["tools"]),
    );
    expect(
      tools.slice(0, -1).every((t) => t?.some((x) => x.name === "answer")),
    ).toBe(true);
    expect(tools.at(-1)).toEqual([
      expect.objectContaining({
        name: "answer",
        input_schema: RETRO_REPLY_JSON_SCHEMA,
      }),
    ]);
  });

  test("the retro's answer call is its reply: its first call is written, the text and any later call are not", async () => {
    const dataSet = writeDataSet(jsonl(LINES));
    const out = join(tempDir(), "prepared.json");
    const good = {
      kind: "retro",
      causes: [{ text: "builds waited", cites: [hex32("a1"), D2] }],
      went_well: [{ text: "accepted first time", cites: [D1] }],
    };
    const twoCalls = message(
      [
        { type: "text", text: "A draft. Wait, corrected reply:" },
        { type: "tool_use", id: "toolu_retro_1", name: "answer", input: good },
        {
          type: "tool_use",
          id: "toolu_retro_2",
          name: "answer",
          input: { kind: "retro", causes: "not a list" },
        },
      ],
      "tool_use",
    );
    const run = await flight(
      ["prepare", dataSet, out],
      [...FULL.slice(0, -1), twoCalls, finalReply("never sent")],
    );
    expect(run.stderr).not.toContain("could not prepare");
    expect(run.code).toBe(0);
    expect(run.sent).toHaveLength(FULL.length);
    const written = z
      .object({
        retro: z.object({
          causes: z.array(z.object({ text: z.string() })),
          wentWell: z.array(z.object({ text: z.string() })),
        }),
      })
      .parse(JSON.parse(readFileSync(out, "utf8")));
    expect(written.retro.causes.map((c) => c.text)).toEqual(["builds waited"]);
    expect(written.retro.wentWell.map((c) => c.text)).toEqual([
      "accepted first time",
    ]);
    expect(run.stderr.split("\n").at(-2)).toMatch(
      /calls=1 .* tools=answer,answer outcome=retro$/,
    );
  });

  test("a retro answer call citing a commit is withheld and run once more, and a passing retry is written", async () => {
    const dataSet = writeDataSet(jsonl(LINES));
    const out = join(tempDir(), "prepared.json");
    const commit = "1".repeat(40);
    const run = await flight(
      ["prepare", dataSet, out],
      [
        ...FULL.slice(0, -1),
        answerCall({
          kind: "retro",
          causes: [{ text: "builds waited", cites: [commit, D2] }],
          went_well: [],
        }),
        answerCall({
          kind: "retro",
          causes: [{ text: "builds waited", cites: [hex32("a1"), D2] }],
          went_well: [],
        }),
      ],
    );
    expect(run.code).toBe(0);
    expect(run.sent).toHaveLength(FULL.length + 1);
    const records = run.stderr
      .split("\n")
      .filter((l) => l.startsWith("flight: model="));
    expect(records.slice(-2).map((l) => l.replace(/.*outcome=/, ""))).toEqual([
      "withheld",
      "retro",
    ]);
  });

  test("a retro answer call in the wrong form, twice, is printed as it came and writes nothing", async () => {
    const dataSet = writeDataSet(jsonl(LINES));
    const dir = tempDir();
    const out = join(dir, "prepared.json");
    const bad = { kind: "retro", causes: [{ text: "no cites" }] };
    const run = await flight(
      ["prepare", dataSet, out],
      [...FULL.slice(0, -1), answerCall(bad), answerCall(bad)],
    );
    expect(run.code).toBe(1);
    expect(run.sent).toHaveLength(FULL.length + 1);
    const lines = run.stderr.split("\n");
    const at = lines.indexOf("could not prepare: the retro");
    expect(lines.slice(at + 1, at + 5)).toEqual([
      "stopped: the model's reply was not in the expected form",
      "--- the model's reply (stop_reason: tool_use) ---",
      JSON.stringify(bad),
      "--- end of the model's reply ---",
    ]);
    expect(readdirSync(dir)).toEqual([]);
  });

  test("the retro schema names the retro reply's fields and kinds", () => {
    const schema = z
      .object({
        properties: z.record(
          z.string(),
          z.looseObject({ enum: z.array(z.string()).optional() }),
        ),
        required: z.array(z.string()),
        additionalProperties: z.boolean(),
      })
      .parse(RETRO_REPLY_JSON_SCHEMA);
    expect(Object.keys(schema.properties).sort()).toEqual([
      "causes",
      "kind",
      "needs",
      "went_well",
    ]);
    expect(schema.properties["kind"]?.enum).toEqual([
      "retro",
      "not_enough_data",
    ]);
    expect(schema.required).toEqual(["kind"]);
    expect(schema.additionalProperties).toBe(false);
  });

  test("it refuses to write over the data set, sending nothing", async () => {
    const dataSet = writeDataSet(jsonl(LINES));
    const run = await flight(["prepare", dataSet, dataSet], FULL);
    expect(run.code).toBe(1);
    expect(run.sent).toHaveLength(0);
    expect(run.stderr).toContain("is the data set");
  });

  async function expectCannotCheck(out: string, code: string): Promise<void> {
    const dataSet = writeDataSet(jsonl(LINES));
    const run = await flight(["prepare", dataSet, out], FULL);
    expect(run.code).toBe(1);
    expect(run.sent).toHaveLength(0);
    expect(run.stderr).toMatch(/^[^\n]*\n$/);
    expect(run.stderr).toContain(`flight: could not check ${out}: ${code}`);
    expect(run.stdout).toBe("");
    expect(readdirSync(dirname(dirname(out)))).toHaveLength(1);
  }

  test.skipIf(IS_ROOT)(
    "a file under a folder that cannot be read is said on stderr, sending nothing",
    () => expectCannotCheck(pathInLockedDir(), "EACCES"),
  );

  test("a file whose path runs through a file is said on stderr, sending nothing", () =>
    expectCannotCheck(pathThroughFile(), "ENOTDIR"));

  test("it takes exactly two files and no flags", async () => {
    const dataSet = writeDataSet(jsonl(LINES));
    for (const argv of [
      ["prepare", dataSet],
      ["prepare", dataSet, "a.json", "b.json"],
      ["prepare", dataSet, "a.json", "--log", "x.db"],
      ["prepare", dataSet, "a.json", "--since", "2026-11-01"],
    ]) {
      const run = await flight(argv, FULL);
      expect(run.code).toBe(2);
      expect(run.stderr).toContain("flight prepare <data set> <file>");
      expect(existsSync("a.json")).toBe(false);
    }
  });
});

test("isSameFile finds one file by its resolved path or a hard link, and tells two files apart", () => {
  const dir = tempDir();
  const a = join(dir, "a");
  writeFileSync(a, "x");
  linkSync(a, join(dir, "b"));
  writeFileSync(join(dir, "c"), "x");
  const yes = { ok: true, value: true };
  const no = { ok: true, value: false };
  expect(isSameFile(a, join(dir, ".", "a"))).toEqual(yes);
  expect(isSameFile(join(dir, "b"), a)).toEqual(yes);
  expect(isSameFile(join(dir, "c"), a)).toEqual(no);
  expect(isSameFile(join(dir, "missing"), a)).toEqual(no);
});

describe("the ask prompt and the suggested questions (issue #9)", () => {
  const prompt = readFileSync(ASK_PROMPT_URL, "utf8");

  test("it says how to answer each suggested question, word for word", () => {
    for (const question of SUGGESTED_QUESTIONS) {
      expect(prompt).toContain(`"${question}"`);
    }
  });

  test("it names orc's real values, as the retro's prompt does", () => {
    const values = [
      // orc.agent.finished.v1 agent and outcome
      "`design`",
      "`spec-review`",
      "`test`",
      "`engineering`",
      "`code-review`",
      "`timed out`",
      // orc.command.finished.v1 command and outcome
      "`run`",
      "`send-back`",
      "`stopped`",
      // orc.review.recorded.v1 and orc.checks.recorded.v1
      "`changes_requested`",
      "`blocking`",
      "`passed`",
      // orc.run.escalated.v1 kind
      "`build attempts`",
      "`rules`",
      "`review rounds`",
      "`frozen tests`",
      // orc.owner.decided.v1 decision and orc.owner.judged.v1 verdict
      "`approved`",
      "`answered`",
      "`reopened`",
      "`allowed`",
      "`allowed past review`",
      "`sent back`",
      "`corrected tests`",
      "`accepted`",
      "`released`",
      "`merged`",
      "`works`",
      "`problems`",
    ];
    for (const value of values) expect(prompt).toContain(value);
    expect(prompt).toContain(
      "A build attempt is one `orc.agent.finished.v1` with `agent` `engineering`",
    );
  });

  test("tools asked for in one turn all run, and the turn is one model call", async () => {
    const opened = openDataSet(writeDataSet(jsonl(LINES)));
    if (!opened.ok) throw new Error(opened.error.kind);
    const several = {
      ...toolUse("find_events", { type: "orc.owner.decided.v1" }),
      content: [
        {
          type: "tool_use",
          id: "toolu_several_1",
          name: "find_events",
          input: { type: "orc.owner.decided.v1" },
        },
        {
          type: "tool_use",
          id: "toolu_several_2",
          name: "find_events",
          input: { type: "orc.command.finished.v1", delivery: D1 },
        },
        {
          type: "tool_use",
          id: "toolu_several_3",
          name: "list_deliveries",
          input: {},
        },
      ],
    };
    const model = replay([several, answer("accepted twice", [hex32("a3")])]);
    try {
      const result = await ask("Which changes were accepted?", {
        log: opened.value.log.reader,
        model: anthropicRunner(API_KEY, model.fetch),
        prompt,
        clock: () => 0,
      });
      if (!result.ok) throw new Error(result.error.kind);
      expect(result.value.record.calls).toBe(2);
      expect(result.value.record.tools).toEqual([
        "find_events",
        "find_events",
        "list_deliveries",
      ]);
      const second = model.sent[1];
      if (!second) throw new Error("no second request");
      const results = toolResults(second);
      expect(results).toHaveLength(3);
      expect(results.every((r) => !r.isError)).toBe(true);
    } finally {
      opened.value.log.close();
    }
  });
});
