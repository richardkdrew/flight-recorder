// The `flight` command: its usage errors, its configuration errors, what it prints for each outcome,
// and the line it writes about each question.

import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import * as z from "zod";

import {
  ANSWER_TOOL,
  ASK_PROMPT_URL,
  MODEL,
  Reply,
  REPLY_JSON_SCHEMA,
} from "@flight/core";

import { clean, NO_CREDENTIAL_LINE } from "../src/cli.ts";
import {
  ACCESS_TOKEN,
  API_KEY,
  flight,
  signInConfigDir,
  syntheticLog,
  tempDir,
  useConfigDir,
} from "./harness.ts";
import { answerCall, finalReply, HANG, message, toolUse } from "./replay.ts";

const FRICTION = "f9ff6b379a7ad13c5abf91888aae3160";

describe("usage", () => {
  test.each([
    [[]],
    [["frobnicate"]],
    [["ask"]],
    [["ask", "  "]],
    [["ask", "one", "two"]],
    [["ask", "a question", "--verbose"]],
    [["ask", "a question", "--log"]],
    [["seed"]],
    [["seed", "a.db", "b.db"]],
    [["seed", "a.db", "--log", "b.db"]],
  ])("%j is a usage error: exit 2, with the usage on stderr", async (argv) => {
    const run = await flight(argv);
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("usage: flight ask");
    expect(run.stdout).toBe("");
    expect(run.sent).toHaveLength(0);
  });

  test("--help prints the usage on stdout and exits 0", async () => {
    const run = await flight(["--help"]);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("usage: flight ask");
  });
});

describe("the default log", () => {
  test.each([
    ["ask", "factory", ["ask", "a question"]],
    ["retro", "factory", ["retro"]],
    ["propose", "factory", ["propose"]],
    ["export", "orc", ["export", "events.jsonl"]],
  ])("flight %s reads the log of %s", async (_command, folder, argv) => {
    const state = join(tempDir(), "state");
    const run = await flight(argv, [], { env: { XDG_STATE_HOME: state } });
    expect(run.code).toBe(1);
    expect(run.stderr).toBe(
      `flight: no event log at ${join(state, folder, "events.db")}\n`,
    );
  });
});

describe("configuration", () => {
  test("a missing ANTHROPIC_API_KEY with no sign-in exits 1 and says to set it or sign in, before any model call", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [],
      { env: {} },
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toBe(`${NO_CREDENTIAL_LINE}\n`);
    expect(run.stdout).toBe("");
    expect(run.headers).toHaveLength(0);
  });

  test("with no ANTHROPIC_API_KEY, the Anthropic CLI's sign-in is used for every request", async () => {
    useConfigDir(signInConfigDir());
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [
        toolUse("describe_log", {}),
        toolUse("find_events", { type: "orc.friction.noted.v1" }),
        finalReply({ kind: "answer", text: "ok", cites: [FRICTION] }),
      ],
      { env: {} },
    );
    expect(run.code).toBe(0);
    expect(run.headers).toHaveLength(3);
    for (const headers of run.headers) {
      expect(headers["authorization"]).toBe(`Bearer ${ACCESS_TOKEN}`);
      expect(headers["x-api-key"]).toBeUndefined();
    }
  });

  test("a key that is set wins over the sign-in, which no request carries", async () => {
    useConfigDir(signInConfigDir());
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [
        toolUse("describe_log", {}),
        toolUse("find_events", { type: "orc.friction.noted.v1" }),
        finalReply({ kind: "answer", text: "ok", cites: [FRICTION] }),
      ],
    );
    expect(run.code).toBe(0);
    expect(run.headers).toHaveLength(3);
    for (const headers of run.headers) {
      const values = Object.values(headers);
      expect(values.some((v) => v.includes(API_KEY))).toBe(true);
      expect(values.some((v) => v.includes(ACCESS_TOKEN))).toBe(false);
    }
  });

  test("a sign-in that cannot be read exits 1 with the reason on one line, before any model call", async () => {
    const dir = signInConfigDir();
    const credentials = join(dir, "credentials", "default.json");
    writeFileSync(credentials, "{ not json\n");
    chmodSync(credentials, 0o600);
    useConfigDir(dir);
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [],
      { env: {} },
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toMatch(
      /^flight: could not read the Anthropic CLI sign-in: \S[^\n]*\n$/,
    );
    expect(run.stdout).toBe("");
    expect(run.headers).toHaveLength(0);
  });

  test("a file that is not an event log exits 1 and says so", async () => {
    const other = join(tempDir(), "not-a-log.txt");
    writeFileSync(other, "just text\n");
    const run = await flight(["ask", "a question", "--log", other]);
    expect(run.code).toBe(1);
    expect(run.stderr).toContain(`${other} is not an event log`);
  });

  test("a folder where the log should be is no event log", async () => {
    const dir = tempDir();
    const run = await flight(["ask", "a question", "--log", dir]);
    expect(run.code).toBe(1);
    expect(run.stderr).toContain(`no event log at ${dir}`);
  });

  // Root reads through permissions, so the folder would not stop it.
  test.skipIf(process.getuid?.() === 0)(
    "a log in a folder the user cannot search exits 1 and says so",
    async ({ onTestFinished }) => {
      const dir = join(tempDir(), "locked");
      mkdirSync(dir);
      const path = join(dir, "events.db");
      chmodSync(dir, 0o000);
      onTestFinished(() => {
        chmodSync(dir, 0o700);
      });
      const run = await flight(["ask", "a question", "--log", path]);
      expect(run.code).toBe(1);
      expect(run.stderr).toContain(`${path} is not an event log`);
      expect(run.stderr).toContain("EACCES");
      expect(run.sent).toHaveLength(0);
    },
  );
});

describe("output", () => {
  test("model text reaches the terminal with its control characters removed", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [
        toolUse("find_events", { type: "orc.friction.noted.v1" }),
        finalReply({
          kind: "answer",
          text: "one \u001b[31mred\u001b[0m note\u0007\nand a second line",
          cites: [FRICTION],
        }),
      ],
    );
    expect(run.code).toBe(0);
    expect(run.stdout).toBe(
      `one [31mred[0m note\nand a second line\ncited: ${FRICTION}\n`,
    );
  });

  test("clean removes control characters but keeps tabs and newlines", () => {
    expect(clean("a\tb\nc\u0000d\u001be\u007ff\u009bg\rh")).toBe(
      "a\tb\ncdefgh",
    );
  });

  test("what the data would need is printed on one line", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [
        finalReply({
          kind: "not_enough_data",
          needs: "more deliveries\n  from each version",
        }),
      ],
    );
    expect(run.code).toBe(0);
    expect(run.stdout).toBe(
      "not enough data yet: more deliveries from each version\n",
    );
  });

  test("a withheld answer names each failed id and why", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [
        finalReply({
          kind: "answer",
          text: "WITHHELD",
          cites: [FRICTION, "0".repeat(32)],
        }),
      ],
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toContain(
      `answer withheld: ${FRICTION} (no tool returned it for this question), ${"0".repeat(32)} (not in the log)`,
    );
    expect(run.stdout + run.stderr).not.toContain("WITHHELD\n");
  });

  test("a model call that fails exits 1 with a plain message and no answer", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [],
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toContain("stopped: the model call failed:");
    expect(run.stdout).toBe("");
  });

  test("Ctrl-C stops the question: 'stopped: cancelled', exit 130", async () => {
    const cancel = new AbortController();
    const running = flight(
      ["ask", "a question", "--log", syntheticLog()],
      [HANG],
      { signal: cancel.signal },
    );
    setTimeout(() => {
      cancel.abort();
    }, 50);
    const run = await running;
    expect(run.code).toBe(130);
    expect(run.stderr).toContain("stopped: cancelled");
    expect(run.stdout).toBe("");
  });
});

describe("the line about each question", () => {
  test("names the model, the prompt's hash, the calls, the tokens, the time, the tools and the outcome", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [
        toolUse("describe_log", {}),
        toolUse("find_events", { type: "orc.friction.noted.v1" }),
        finalReply({ kind: "answer", text: "ok", cites: [FRICTION] }),
      ],
    );
    expect(run.code).toBe(0);
    const hash = createHash("sha256")
      .update(readFileSync(ASK_PROMPT_URL))
      .digest("hex");
    const line = run.stderr
      .split("\n")
      .find((l) => l.startsWith("flight: model="));
    expect(line).toMatch(
      new RegExp(
        `^flight: model=${MODEL} prompt=${hash.slice(0, 12)} calls=3 tokens_in=300 tokens_out=30 seconds=\\d+\\.\\d tools=describe_log,find_events outcome=answer$`,
      ),
    );
  });

  test("is written for a failure too", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [finalReply("not json")],
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toContain(
      "stopped: the model's reply was not in the expected form",
    );
    expect(run.stderr).toMatch(/calls=1 .* tools=none outcome=bad_reply/);
  });
});

describe("the final reply's form", () => {
  test.each([
    ["prose", "The answer is yes."],
    [
      "JSON in a code fence",
      '```json\n{"kind":"not_enough_data","needs":"x"}\n```',
    ],
    ["an unknown kind", '{"kind":"maybe","text":"x"}'],
    ["an extra field", '{"kind":"not_enough_data","needs":"x","also":1}'],
    ["cites that are not strings", '{"kind":"answer","text":"x","cites":[1]}'],
    ["an empty answer", '{"kind":"answer","text":"","cites":[]}'],
  ])("%s is rejected, never repaired", async (_, text) => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [finalReply(text)],
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toContain(
      "stopped: the model's reply was not in the expected form",
    );
    expect(run.stdout).toBe("");
  });

  test("at a terminal, a rejected reply's calls and text are printed after the failure line, before the record line", async () => {
    const text = 'I now have what I need.\n\n{"kind":"answer"}\u001b[31m';
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [finalReply(text)],
      { stderrIsTerminal: true },
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toBe(
      "stopped: the model's reply was not in the expected form\n" +
        "--- the model's calls (1) ---\n" +
        'call 1 text: I now have what I need.\n\n{"kind":"answer"}[31m\n' +
        "--- end of the model's calls ---\n" +
        "--- the model's reply (stop_reason: end_turn) ---\n" +
        'I now have what I need.\n\n{"kind":"answer"}[31m\n' +
        "--- end of the model's reply ---\n" +
        run.stderr.slice(run.stderr.indexOf("flight: model=")),
    );
    expect(run.stderr).toMatch(/\nflight: model=\S+ .* outcome=bad_reply\n$/);
  });

  test("an empty rejected reply says it had no text", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [finalReply("")],
      { stderrIsTerminal: true },
    );
    expect(run.stderr).toContain(
      "call 1: (nothing)\n--- end of the model's calls ---\n" +
        "--- the model's reply (stop_reason: end_turn) ---\n(no text)\n--- end of the model's reply ---\n",
    );
  });

  test("with stderr redirected, no text of the model is printed: only that it is not shown", async () => {
    const text = "A PRIVATE NOTE the model repeated, not in the form";
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [
        toolUse("find_events", { type: "orc.friction.noted.v1" }),
        finalReply(text),
      ],
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toBe(
      "stopped: the model's reply was not in the expected form\n" +
        "the model's calls and reply are not shown: stderr is not a terminal\n" +
        run.stderr.slice(run.stderr.indexOf("flight: model=")),
    );
    expect(run.stderr).not.toContain("PRIVATE NOTE");
    expect(run.stderr).not.toContain("orc.friction.noted.v1");
  });

  test("with stderr redirected, a stop at the cap of model calls prints none of their inputs", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [toolUse("find_events", { type: "SECRET-TYPE" })],
      { limits: { modelCalls: 1 } },
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toContain("stopped: reached the limit of 1");
    expect(run.stderr).toContain("are not shown: stderr is not a terminal");
    expect(run.stderr).not.toContain("SECRET-TYPE");
  });

  test("at a terminal, a stop at the cap of model calls prints each call's tools with their inputs and its text", async () => {
    const turn = message(
      [
        { type: "text", text: "Let me look." },
        {
          type: "tool_use",
          id: "toolu_test_look",
          name: "describe_log",
          input: {},
        },
      ],
      "tool_use",
    );
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [turn, toolUse("find_events", { type: "orc.review.recorded.v1" })],
      { limits: { modelCalls: 2 }, stderrIsTerminal: true },
    );
    expect(run.code).toBe(1);
    const lines = run.stderr.split("\n");
    expect(lines.slice(0, 6)).toEqual([
      "stopped: reached the limit of 2 model calls for one question",
      "--- the model's calls (2) ---",
      "call 1: describe_log {}",
      "call 1 text: Let me look.",
      'call 2: find_events {"type":"orc.review.recorded.v1"}',
      "--- end of the model's calls ---",
    ]);
    expect(lines[6]).toMatch(/^flight: model=.* outcome=call_cap$/);
  });

  test("a withheld answer's text is never printed, even at a terminal", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [
        toolUse("describe_log", {}),
        answerCall({
          kind: "answer",
          text: "WITHHELD-TEXT",
          cites: ["0".repeat(32)],
        }),
      ],
      { stderrIsTerminal: true },
    );
    expect(run.code).toBe(1);
    expect(run.stderr).toContain("call 1: describe_log {}");
    expect(run.stderr).toContain("call 2: the answer, withheld, so not shown");
    expect(run.stderr).not.toContain("the model's reply (");
    expect(run.stderr).not.toContain("WITHHELD-TEXT");
  });

  test("Ctrl-C prints no calls", async () => {
    const cancel = new AbortController();
    const running = flight(
      ["ask", "a question", "--log", syntheticLog()],
      [toolUse("describe_log", {}), HANG],
      { signal: cancel.signal, stderrIsTerminal: true },
    );
    setTimeout(() => {
      cancel.abort();
    }, 50);
    const run = await running;
    expect(run.code).toBe(130);
    expect(run.stderr).not.toContain("the model's calls");
  });
});

describe("the answer tool", () => {
  test("every call offers the answer tool, whose input schema is the reply's, and no output_config", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [
        toolUse("describe_log", {}),
        answerCall({ kind: "not_enough_data", needs: "more" }),
      ],
    );
    expect(run.code).toBe(0);
    expect(run.sent).toHaveLength(2);
    for (const request of run.sent) {
      expect(request.body).not.toHaveProperty("output_config");
      const tools = z
        .array(z.looseObject({ name: z.string(), input_schema: z.unknown() }))
        .parse(request.body["tools"]);
      expect(tools.map((t) => t.name)).toEqual([
        "describe_log",
        "list_deliveries",
        "read_delivery",
        "find_events",
        "delivery_facts",
        ANSWER_TOOL,
      ]);
      expect(tools.at(-1)?.input_schema).toEqual(REPLY_JSON_SCHEMA);
    }
  });

  test("its call is the final reply: no further request is sent, and the answer is printed", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [
        toolUse("find_events", { type: "orc.friction.noted.v1" }),
        answerCall(
          { kind: "answer", text: "One note.", cites: [FRICTION] },
          "Here is my answer.",
        ),
        finalReply({ kind: "not_enough_data", needs: "never sent" }),
      ],
    );
    expect(run.code).toBe(0);
    expect(run.sent).toHaveLength(2);
    expect(run.stdout).toBe(`One note.\ncited: ${FRICTION}\n`);
    expect(run.stderr).toMatch(/calls=2 .* tools=find_events,answer /);
  });

  test("its call alongside other tools is still the final reply, and those tools are not run", async () => {
    const both = message(
      [
        {
          type: "tool_use",
          id: "toolu_test_alongside",
          name: "describe_log",
          input: {},
        },
        {
          type: "tool_use",
          id: "toolu_test_answer",
          name: "answer",
          input: { kind: "not_enough_data", needs: "more" },
        },
      ],
      "tool_use",
    );
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [both],
    );
    expect(run.code).toBe(0);
    expect(run.sent).toHaveLength(1);
    expect(run.stdout).toBe("not enough data yet: more\n");
  });

  test("its input in the wrong form is rejected, never repaired, and printed at a terminal as JSON", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [answerCall({ kind: "answer", text: "x" })],
      { stderrIsTerminal: true },
    );
    expect(run.code).toBe(1);
    expect(run.sent).toHaveLength(1);
    expect(run.stderr).toContain(
      "stopped: the model's reply was not in the expected form\n",
    );
    expect(run.stderr).toContain(
      "--- the model's reply (stop_reason: tool_use) ---\n" +
        '{"kind":"answer","text":"x"}\n' +
        "--- end of the model's reply ---\n",
    );
  });

  test("the JSON schema names exactly the reply's kinds and fields, and requires only kind", () => {
    const fields = new Set(
      Reply.options.flatMap((option) => Object.keys(option.shape)),
    );
    const schema = z
      .object({
        properties: z.record(
          z.string(),
          z.looseObject({ enum: z.unknown().optional() }),
        ),
        required: z.unknown(),
        additionalProperties: z.unknown(),
      })
      .parse(REPLY_JSON_SCHEMA);
    expect(new Set(Object.keys(schema.properties))).toEqual(fields);
    expect(schema.properties["kind"]?.enum).toEqual(
      Reply.options.map((option) => option.shape.kind.value),
    );
    expect(schema.required).toEqual(["kind"]);
    expect(schema.additionalProperties).toBe(false);
  });
});

describe("limits", () => {
  test("a limit that is not a positive whole number is a bug, not a question", async () => {
    await expect(
      flight(["ask", "a question", "--log", syntheticLog()], [], {
        limits: { modelCalls: 0 },
      }),
    ).rejects.toThrow("limit modelCalls must be a positive whole number");
  });

  test("the output cap of each call is sent with it", async () => {
    const run = await flight(
      ["ask", "a question", "--log", syntheticLog()],
      [finalReply({ kind: "not_enough_data", needs: "x" })],
      { limits: { outputTokens: 512 } },
    );
    expect(run.sent[0]?.body["max_tokens"]).toBe(512);
  });
});
