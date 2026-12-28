// `flight retro` and `flight propose` on the factory's own log (ADR 0013): which outcomes odd status changes cover, how
// a section is printed, and what a proposal may not name. The acceptance tests of outcome 002 hold the ordinary cases.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";
import * as z from "zod";

import {
  prepareAnswers,
  propose,
  PROPOSE_FACTORY_PROMPT_URL,
  retro,
  RETRO_FACTORY_PROMPT_URL,
  SUGGESTED_QUESTIONS,
  type LogReader,
  type PrepareDeps,
  type PrepareResult,
} from "@flight/core";

import type { DataSetEvent } from "../src/seed.ts";
import { anthropicRunner } from "../src/model.ts";
import { openLog } from "../src/sqlite-log.ts";
import {
  API_KEY,
  event,
  factoryEvent as at,
  flight,
  hex32,
  makeLog,
  type Run,
} from "./harness.ts";
import { finalReply, replay } from "./replay.ts";

const BETA = "/Users/someone/Clients/beta-site";
const RETRO_PROMPT = readFileSync(RETRO_FACTORY_PROMPT_URL, "utf8");
const PROPOSE_PROMPT = readFileSync(PROPOSE_FACTORY_PROMPT_URL, "utf8");
const NOTHING = finalReply({ kind: "not_enough_data", needs: "a test" });

const sha256 = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

const status = (
  id: string,
  time: string,
  to: string,
  by = "owner",
  fields: Partial<DataSetEvent> = {},
): DataSetEvent =>
  at(
    id,
    time,
    "outcome.status_changed.v1",
    { status: to, by },
    { change: null, ...fields },
  );
const run = (
  id: string,
  time: string,
  fields: Partial<DataSetEvent> = {},
): DataSetEvent =>
  at(
    id,
    time,
    "agent.finished.v2",
    { role: "builder", outcome: "succeeded" },
    fields,
  );

/** `flight retro <args>` on a log of `events`, whose model finds nothing unless `replies` are given. */
const retroOn = (
  events: readonly DataSetEvent[],
  args: readonly string[] = [],
  replies: readonly Record<string, unknown>[] = [NOTHING],
): Promise<Run> =>
  flight(["retro", ...args, "--log", makeLog(events)], replies);

const headings = (ran: Run): string[] =>
  ran.stdout.split("\n").filter((line) => line.startsWith("## "));

/** alpha-shop's 001-x and beta-site's 001-x, each made Complete after one builder run. */
const TWO: readonly DataSetEvent[] = [
  run("a1", "09:00"),
  status("a2", "10:00", "complete"),
  run("b1", "09:30", { project: BETA }),
  status("b2", "11:00", "complete", "owner", { project: BETA }),
];

describe("the outcomes a retro covers", () => {
  test("an outcome reopened after the Owner made it Complete is not covered, whoever reopened it", async () => {
    const ran = await retroOn([
      ...TWO,
      status("a3", "12:00", "in-progress", "chief"),
    ]);
    expect(headings(ran)).toEqual(["## beta-site/001-x"]);
    expect(ran.stdout).toContain(
      "not enough data yet: causes need at least 2 outcomes made Complete, and this range has 1\n",
    );
    expect(ran.sent).toHaveLength(0);
  });

  test("of two changes of status at the same time, the one recorded last settles it", async () => {
    const reopened = status("a3", "10:00", "in-progress");
    const [first, complete, ...rest] = TWO;
    if (!first || !complete) throw new Error("the fixture is short");
    expect(
      headings(await retroOn([first, complete, reopened, ...rest])),
    ).toEqual(["## beta-site/001-x"]);
    expect(
      headings(await retroOn([first, reopened, complete, ...rest])),
    ).toEqual(["## alpha-shop/001-x", "## beta-site/001-x"]);
  });

  test("reopening one project's outcome leaves another project's of the same name covered, and --since looks at the last Complete", async () => {
    const again = [
      ...TWO,
      status("b3", "12:00", "in-progress", "owner", { project: BETA }),
      status("b4", "12:00", "complete", "owner", {
        project: BETA,
        time: "2026-12-03T12:00:00+00:00",
      }),
    ];
    expect(headings(await retroOn(again))).toEqual([
      "## alpha-shop/001-x",
      "## beta-site/001-x",
    ]);
    const since = await retroOn(again, ["--since", "2026-12-02"]);
    expect(headings(since)).toEqual(["## beta-site/001-x"]);
    // All of its events, those before the day among them.
    expect(since.stdout).toContain("build attempts: 1");
  });

  test("an eval, an outcome of no project and a status with no one's name are not covered", async () => {
    const ran = await retroOn([
      status("a1", "09:00", "complete", "owner", { project: "eval:builder" }),
      status("a2", "09:10", "complete", "owner", { project: null }),
      at("a3", "09:20", "outcome.status_changed.v1", { status: "complete" }),
    ]);
    expect(ran.stdout).toBe(
      "# Retro: no outcomes made Complete\n\nnot enough data yet: causes need at least 2 outcomes made Complete, and this range has 0\n",
    );
  });
});

describe("a section", () => {
  test("prints each count with the ids it rests on, and a row for each stop", async () => {
    const stop = (
      id: string,
      time: string,
      data: Record<string, unknown>,
      change = "7",
    ): DataSetEvent => at(id, time, "task.stopped.v1", data, { change });
    const decided = (
      id: string,
      time: string,
      decision: string,
      by: string,
      change = "7",
    ): DataSetEvent =>
      at(id, time, "decision.made.v2", { decision, by }, { change });
    const ran = await retroOn([
      run("a1", "09:00"),
      stop("a2", "09:10", {
        reason: "rule stops",
        kinds: ["ci", "a|b"],
        whose: "owner",
        count: 2,
      }),
      // The Owner answers with another decision than the one that lets the stop through, which is the Chief's.
      decided("a3", "09:40", "ran role", "owner"),
      decided("a4", "10:00", "allowed", "chief"),
      at("a5", "10:10", "review.recorded.v2", {
        verdict: "changes_requested",
        blocking: 1,
        should_fix: 2,
        observation: 3,
      }),
      stop("a6", "10:20", { reason: "review rounds", whose: "chief" }, "12"),
      at(
        "a7",
        "10:30",
        "friction.noted.v1",
        { title: "slow | *tests*" },
        { change: null, delivery: null },
      ),
      status("a8", "11:00", "complete"),
    ]);
    const id = (label: string): string => `\`${hex32(label)}\``;
    expect(ran.stdout).toBe(
      [
        "# Retro: 1 outcome made Complete 2026-12-01 to 2026-12-01",
        "",
        "## alpha-shop/001-x",
        "",
        `Made Complete 2026-12-01 (${id("a8")}), tasks 7, 12.`,
        "",
        `- build attempts: 1 (${id("a1")})`,
        `- reviews sent back: 1, reviews passed: 0 (${id("a5")} changes\\_requested)`,
        "- findings of these reviews: blocking: 1, should fix: 2, observations: 3",
        `- decisions by the Owner: 1 (${id("a3")})`,
        `- decisions by the Chief: 1 (${id("a4")})`,
        "- stops: 2",
        "",
        "| Stop | Event | Task | To decide | Allowed by | Event | Waited on the Owner |",
        "|---|---|---|---|---|---|---|",
        `| rule stops: ci, a\\|b (2) | ${id("a2")} | 7 | the Owner | the Chief | ${id("a4")} | 30 min, until ran role ${id("a3")} |`,
        `| review rounds | ${id("a6")} | 12 | the Chief | no one |  |  |`,
        "",
        "Friction notes:",
        "",
        `- slow | \\*tests\\* (${id("a7")})`,
        "",
        "not enough data yet: causes need at least 2 outcomes made Complete, and this range has 1",
        "",
      ].join("\n"),
    );
  });

  test("with no stop has no table, and a note goes under the outcome its project was working on", async () => {
    const note = (id: string, time: string, project: string, title: unknown) =>
      at(
        id,
        time,
        "friction.noted.v1",
        { title },
        { project, change: null, delivery: null },
      );
    const ran = await retroOn([
      ...TWO,
      note("c1", "09:40", BETA, "beta was slow"),
      note("c2", "09:50", "/Users/someone/Work/other", "another project"),
      note("c3", "10:30", BETA, 7),
    ]);
    const [, alpha = "", beta = "", other = ""] = ran.stdout.split("\n## ");
    expect(alpha).toContain("- stops: 0\n\nFriction notes: none.");
    expect(beta).toContain(
      `Friction notes:\n\n- beta was slow (\`${hex32("c1")}\`)\n- (no note) (\`${hex32("c3")}\`)\n`,
    );
    expect(other).toContain(`- another project (\`${hex32("c2")}\`)`);
  });
});

const CAUSE = { text: "builds ran late", cites: [hex32("a1"), hex32("b1")] };
const CAUSES = finalReply({ kind: "retro", causes: [CAUSE], went_well: [] });
const GOOD = {
  kind: "proposal",
  title: "Start builds earlier",
  problem: "Builds ran late.",
  change: "Have the Chief start a build as soon as the tests are frozen.",
  cites: CAUSE.cites,
};

describe("the model's part", () => {
  test("counts a cause's outcomes, and says when none repeats across the outcomes", async () => {
    expect((await retroOn(TWO, [], [CAUSES])).stdout).toContain(
      "1. builds ran late (2 outcomes, 2 events): ",
    );
    const one = { ...CAUSE, cites: [hex32("a1"), "alpha-shop/001-x"] };
    const none = finalReply({ kind: "retro", causes: [one], went_well: [] });
    expect((await retroOn(TWO, [], [none])).stdout).toContain(
      "No cause repeats across these outcomes.\n",
    );
  });

  test("gets the factory's instructions, and the proposal its own", async () => {
    const ran = await flight(
      ["propose", "--log", makeLog(TWO)],
      [CAUSES, finalReply(GOOD)],
    );
    expect(ran.sent.map((s) => s.body["system"])).toEqual([
      RETRO_PROMPT,
      PROPOSE_PROMPT,
    ]);
    expect(ran.stdout).toContain("Rests on (2 outcomes, 2 events): ");
    expect(ran.stdout).toContain(
      "from a retro of 2 outcomes made Complete 2026-12-01 to 2026-12-01; the ids are events in the factory's log.",
    );
  });

  test.each([
    ["an outcome's name", "001-x", "it names 001-x"],
    [
      "an outcome's name with its project",
      "beta-site/001-x",
      "it names beta-site/001-x",
    ],
    [
      "a project no outcome covered is of",
      "gamma-tools",
      "it holds private detail: the project gamma-tools",
    ],
  ])("a proposal that holds %s is withheld", async (_, name, why) => {
    const elsewhere = run("c1", "09:45", {
      project: "/Users/someone/Work/gamma-tools",
    });
    const ran = await flight(
      ["propose", "--log", makeLog([...TWO, elsewhere])],
      [CAUSES, finalReply({ ...GOOD, problem: `It was slow in ${name}.` })],
    );
    expect(ran.code).toBe(1);
    expect(ran.stderr).toContain(`proposal withheld: ${why}\n`);
    expect(ran.stdout).not.toContain("## Proposal");
  });
});

describe("private detail in an event's data (ADR 0015)", () => {
  const PRIVATE = "see /Users/x/a.ts, mail a.b@example.com";
  const FILTERED = "see [path], mail [email address]";

  const Request = z.object({
    messages: z.tuple([z.object({ content: z.string() })]),
  });
  const SentEvent = z.object({ id: z.string(), data: z.unknown() });
  const SentData = z.object({
    outcomes: z.array(z.object({ events: z.array(SentEvent) })),
    friction_notes: z.array(SentEvent),
  });

  /** The data of each event the retro of `log` sends the model, by the event's id. */
  async function sentFrom(log: string): Promise<Map<string, unknown>> {
    const ran = await flight(["retro", "--log", log], [NOTHING]);
    const { content } = Request.parse(ran.sent[0]?.body).messages[0];
    const json = content.slice(
      content.indexOf("<retro>") + "<retro>".length,
      content.lastIndexOf("</retro>"),
    );
    const { outcomes, friction_notes } = SentData.parse(JSON.parse(json));
    return new Map(
      [...outcomes.flatMap((o) => o.events), ...friction_notes].map((e) => [
        e.id,
        e.data,
      ]),
    );
  }

  // Written out again here, so naming one more field as safe is a decision this test asks about.
  const SAFE: Readonly<Record<string, readonly string[]>> = {
    "agent.finished.v2": ["session", "role", "harness", "brief", "outcome"],
    "checks.recorded.v2": ["session", "commit"],
    "command.finished.v1": ["session", "outcome"],
    "decision.made.v2": ["session", "commit", "decision", "by", "role"],
    "eval.finished.v2": ["session", "role", "harness"],
    "friction.noted.v1": ["session", "by"],
    "outcome.created.v1": ["session", "by"],
    "outcome.status_changed.v1": ["session", "status", "by"],
    "review.recorded.v2": ["session", "commit", "verdict", "harness"],
    "session.started.v1": ["session", "harness", "brief"],
    "task.created.v1": ["session", "by"],
    "task.merged.v2": ["session", "commit", "by"],
    "task.pushed.v2": ["session", "commit", "role"],
    "task.stopped.v1": ["session", "commit", "reason", "kinds", "whose"],
    "tests.frozen.v2": ["session", "commit", "tree", "by"],
  };
  /** Every field any type has, and others that none has. */
  const FIELDS = [
    ...new Set(Object.values(SAFE).flat()),
    ...["title", "issue", "allowed", "stops", "command", "failed", "model"],
    ...["exact_model", "harness_version", "effort", "factory", "criteria"],
    ...["comment", "constructor"],
  ];

  test.each(Object.entries(SAFE))(
    "every field of a factory.%s is filtered but for its safe ones",
    async (type, safe) => {
      const data = Object.fromEntries(FIELDS.map((name) => [name, PRIVATE]));
      const sent = await sentFrom(
        makeLog([...TWO, at("c1", "09:10", type, data)]),
      );
      expect(sent.get(hex32("c1"))).toEqual(
        Object.fromEntries(
          FIELDS.map((name) => [
            name,
            safe.includes(name) ? PRIVATE : FILTERED,
          ]),
        ),
      );
    },
  );

  test("a safe field's name makes nothing safe deeper in the data, and numbers, true, false and null stay", async () => {
    const data = { extra: { role: PRIVATE, list: [PRIVATE, 3, true, null] } };
    const sent = await sentFrom(
      makeLog([...TWO, at("c1", "09:10", "agent.finished.v2", data)]),
    );
    expect(sent.get(hex32("c1"))).toEqual({
      extra: { role: FILTERED, list: [FILTERED, 3, true, null] },
    });
  });

  test.each([
    ["text that is not JSON", PRIVATE, FILTERED],
    [
      "a JSON list",
      JSON.stringify([PRIVATE, { by: PRIVATE }]),
      [FILTERED, { by: FILTERED }],
    ],
  ])(
    "when an event's data is %s, every string in it is filtered",
    async (_, raw, expected) => {
      const log = makeLog([...TWO, at("c1", "09:10", "decision.made.v2")]);
      const db = new DatabaseSync(log);
      db.prepare("UPDATE events SET data = ? WHERE id = ?").run(
        raw,
        hex32("c1"),
      );
      db.close();
      expect((await sentFrom(log)).get(hex32("c1"))).toEqual(expected);
    },
  );
});

describe("the instructions for the factory's log", () => {
  test("name only event types the catalogue reads", () => {
    const catalogue = readFileSync(
      new URL(
        "../../../packages/core/src/factory-catalogue.ts",
        import.meta.url,
      ),
      "utf8",
    );
    const named = [RETRO_PROMPT, PROPOSE_PROMPT].flatMap(
      (prompt) => prompt.match(/\bfactory\.[a-z_]+\.[a-z_]+\.v\d+/g) ?? [],
    );
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((type) => !catalogue.includes(`"${type}"`))).toEqual(
      [],
    );
  });
});

describe("the catalogue", () => {
  async function withLog<T>(
    events: readonly DataSetEvent[],
    use: (log: LogReader) => Promise<T>,
  ): Promise<T> {
    const opened = openLog(makeLog(events));
    if (!opened.ok) throw new Error("the test log does not open");
    try {
      return await use(opened.value.reader);
    } finally {
      opened.value.close();
    }
  }

  test("retro() and propose() refuse the factory's log before any request when its instructions are left out", async () => {
    let requests = 0;
    const deps = {
      model: () => {
        requests += 1;
        throw new Error("no request is expected");
      },
      prompt: "orc's",
      proposePrompt: "orc's",
      clock: () => 0,
    };
    await withLog(TWO, async (log) => {
      await expect(retro({ ...deps, log })).rejects.toThrow("factoryPrompt");
      await expect(
        propose({ ...deps, log, factoryPrompt: "the factory's" }),
      ).rejects.toThrow("factoryProposePrompt");
    });
    expect(requests).toBe(0);
  });

  describe("prepareAnswers()", () => {
    const prepareOn = (
      events: readonly DataSetEvent[],
      sent: ReturnType<typeof replay>,
      factorys: Partial<PrepareDeps> = {},
    ): Promise<PrepareResult> =>
      withLog(events, (log) =>
        prepareAnswers(
          {
            log,
            model: anthropicRunner(API_KEY, sent.fetch),
            askPrompt: "orc's ask",
            retroPrompt: "orc's retro",
            clock: () => 0,
            ...factorys,
          },
          { events: events.length, sha256: "0".repeat(64) },
        ),
      );

    test("reads a data set of the factory's with its catalogue and prompts, though it holds an event of orc's", async () => {
      const accepted = event("d1", {
        type: "orc.owner.decided.v1",
        change: "an-orc-change",
        delivery: hex32("dd"),
        data: { decision: "accepted" },
      });
      const model = replay([...SUGGESTED_QUESTIONS.map(() => NOTHING), CAUSES]);
      const result = await prepareOn([...TWO, accepted], model, {
        askFactoryPrompt: "the factory's ask",
        retroFactoryPrompt: "the factory's retro",
      });
      if (!result.ok) throw new Error(result.error.failure.kind);
      const { prompts, retro: made } = result.value.prepared;
      expect(model.sent.map((s) => s.body["system"])).toEqual([
        ...SUGGESTED_QUESTIONS.map(() => "the factory's ask"),
        "the factory's retro",
      ]);
      expect(prompts).toEqual({
        ask: sha256("the factory's ask"),
        retro: sha256("the factory's retro"),
      });
      expect(made.changes.map((c) => c.delivery)).toEqual([
        "alpha-shop/001-x",
        "beta-site/001-x",
      ]);
      expect(made).not.toHaveProperty("catalogue");
    });

    test.each([
      ["askFactoryPrompt", { retroFactoryPrompt: "the factory's" }],
      ["retroFactoryPrompt", { askFactoryPrompt: "the factory's" }],
    ])(
      "refuses the factory's data set before any request when %s is left out",
      async (name, factorys) => {
        const model = replay([]);
        await expect(prepareOn(TWO, model, factorys)).rejects.toThrow(name);
        expect(model.sent).toHaveLength(0);
      },
    );
  });
});
