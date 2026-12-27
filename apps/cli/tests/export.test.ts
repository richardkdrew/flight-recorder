// The curated export (ADR 0008): the filter that removes private detail from a note, what `exportEvents`
// selects and links, and what `flight export` runs, prints and writes.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";

import {
  exportEvents,
  findPrivateDetail,
  removePrivateDetail,
  type PullRequest,
  type Result,
} from "@flight/core";

import {
  isLogFile,
  runCli,
  type CommandResult,
  type CommandRunner,
} from "../src/cli.ts";
import type { DataSetEvent } from "../src/seed.ts";
import { openLog } from "../src/sqlite-log.ts";
import {
  event,
  hex32,
  IS_ROOT,
  makeLog,
  pathInLockedDir,
  pathThroughFile,
  tempDir,
} from "./harness.ts";

const FR = "/Users/someone/Work/flight-recorder";
const OTHER = "/Users/someone/Work/tide-tables";
const D1 = hex32("d1");
const D2 = hex32("d2");

const EVENTS: DataSetEvent[] = [
  event("n0", {
    time: "2026-11-01T08:00:00+00:00",
    project: FR,
    data: { note: "before anything" },
  }),
  event("a1", {
    time: "2026-11-01T09:00:00+00:00",
    type: "orc.command.finished.v1",
    project: FR,
    change: "first",
    delivery: D1,
    data: { command: "build", z: { b: 1, a: [{ d: 1, c: 2 }] } },
  }),
  event("o1", {
    time: "2026-11-01T09:30:00+00:00",
    type: "orc.command.finished.v1",
    project: OTHER,
    change: "theirs",
    delivery: hex32("d9"),
    data: { command: "build" },
  }),
  event("n1", {
    time: "2026-11-01T10:00:00+00:00",
    project: FR,
    data: {
      note: "Tide-Tables broke /Users/someone/x.ts, ask a@b.co",
      extra: 1,
    },
  }),
  event("b1", {
    time: "2026-11-01T11:00:00+00:00",
    type: "orc.command.finished.v1",
    project: FR + "/",
    change: "second",
    delivery: D2,
    data: { command: "build" },
  }),
  event("n2", {
    time: "2026-11-01T12:00:00+00:00",
    project: FR + "/",
    data: { note: 42 },
  }),
];

/** `exportEvents` on a new log of `events` with the pull requests `prs`, counting how often it reads them. */
async function exportOf(
  events: readonly DataSetEvent[],
  prs: readonly PullRequest[] = [],
) {
  const opened = openLog(makeLog(events));
  if (!opened.ok) throw new Error("could not open the test log");
  let reads = 0;
  try {
    const result = await exportEvents(
      opened.value.reader,
      (): Promise<Result<readonly PullRequest[], string>> => {
        reads += 1;
        return Promise.resolve({ ok: true, value: prs });
      },
    );
    return { result, reads };
  } finally {
    opened.value.close();
  }
}

const parsedLines = (lines: readonly string[]) =>
  lines.map((l) => asRecord(JSON.parse(l)));

/** A parsed line as a record; the tests read it by key. */
function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("not an object");
  }
  return Object.fromEntries(Object.entries(value));
}

describe("removePrivateDetail", () => {
  test.each([
    ["see /tmp/a.txt.", "see [path]."],
    ["in ./a, then ~/b: done", "in [path], then [path]: done"],
    ["(`/Users/x/y`)", "(`[path]`)"],
    ['"/home/x"', '"[path]"'],
    ["at tmp/private/var/x; next", "at [path]; next"],
    ["a)b/Users/x c", "[path] c"],
    ["and/or a/b stay", "and/or a/b stay"],
    ["mail Ann.B+x@mail.example.org now", "mail [email address] now"],
    [
      "Tide-Tables and tide-tables2 and tide",
      "[project] and tide-tables2 and [project]",
    ],
    ["nothing private", "nothing private"],
  ])("'%s' becomes '%s'", (note, expected) => {
    expect(removePrivateDetail(note, ["tide-tables", "tide"])).toBe(expected);
    expect(findPrivateDetail([expected], [], ["tide-tables", "tide"])).toBe(
      null,
    );
  });

  test("a name with regular expression syntax is matched as written", () => {
    expect(removePrivateDetail("a.b and axb", ["a.b"])).toBe(
      "[project] and axb",
    );
  });

  test.each([
    ["see /Users/x/file", ["path"], "see [path]"],
    ["see /Users/x/file, then path", ["path"], "see [path], then [project]"],
    [
      "mail a@b.io about email",
      ["email"],
      "mail [email address] about [project]",
    ],
    ["mail a@b.io", ["address"], "mail [email address]"],
    [
      "~/a, a@b.io and project",
      ["project"],
      "[path], [email address] and [project]",
    ],
    [
      "Path: ./a and a@b.io",
      ["path", "email", "address", "project"],
      "[project]: [path] and [email address]",
    ],
  ])(
    "a project named like a marker's word leaves the marker: '%s' with %j",
    (note, names, expected) => {
      expect(removePrivateDetail(note, names)).toBe(expected);
    },
  );

  test("a name next to a marker is still a whole word", () => {
    expect(removePrivateDetail("tide,a@b.io and (tide)", ["tide"])).toBe(
      "[project],[email address] and ([project])",
    );
  });

  test("with no project names, only paths and addresses are replaced", () => {
    expect(removePrivateDetail("x ~/a y@z.io", [])).toBe(
      "x [path] [email address]",
    );
  });
});

describe("exportEvents", () => {
  test("exports only flight-recorder's events, in seq order, with sorted keys and the project's name", async () => {
    const { result } = await exportOf(EVENTS);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const lines = parsedLines(result.value.lines);
    expect(lines.map((l) => l["id"])).toEqual(
      ["n0", "a1", "n1", "b1", "n2"].map(hex32),
    );
    expect(lines.every((l) => l["project"] === "flight-recorder")).toBe(true);
    expect(result.value.lines[1]).toContain(
      '"data":{"command":"build","z":{"a":[{"c":2,"d":1}],"b":1}}',
    );
  });

  test("filters notes with every other project's name, and leaves a note that is not text as it is", async () => {
    const { result } = await exportOf(EVENTS);
    if (!result.ok) throw new Error("export failed");
    const lines = parsedLines(result.value.lines);
    expect(lines[2]?.["data"]).toEqual({
      extra: 1,
      note: "[project] broke [path], ask [email address]",
    });
    expect(lines[4]?.["data"]).toEqual({ note: 42 });
    expect(result.value).toMatchObject({
      events: 5,
      deliveries: 2,
      notes: 3,
      notesChanged: 1,
    });
  });

  test("links each event to its change's one pull request, a note to the change it falls under", async () => {
    const { result } = await exportOf(EVENTS, [
      { number: 7, headRefName: "feat/first" },
      { number: 8, headRefName: "second" },
      { number: 9, headRefName: "fix/theirs" },
    ]);
    if (!result.ok) throw new Error("export failed");
    const links = parsedLines(result.value.lines).map((l) => l["pull_request"]);
    const seven = "https://github.com/richardkdrew/flight-recorder/pull/7";
    // n0 is before any delivery; a branch with no `/` matches nothing; n2's project is written with a
    // trailing `/`, so it falls under b1, of the same written project, not under a1.
    expect(links).toEqual([null, seven, seven, null, null]);
    expect(result.value.unlinked).toBe(3);
  });

  test("two pull requests on the same branch link neither", async () => {
    const { result } = await exportOf(EVENTS, [
      { number: 7, headRefName: "feat/first" },
      { number: 6, headRefName: "fix/first" },
    ]);
    if (!result.ok) throw new Error("export failed");
    expect(
      parsedLines(result.value.lines).every((l) => l["pull_request"] === null),
    ).toBe(true);
  });

  test("a log with no event of flight-recorder is empty, and the pull requests are never read", async () => {
    const { result, reads } = await exportOf(
      EVENTS.map((e) => ({ ...e, project: OTHER })),
    );
    expect(result).toEqual({ ok: false, error: { kind: "empty" } });
    expect(reads).toBe(0);
  });

  test("an event whose data is not JSON stops the export before the pull requests are read", async () => {
    const path = makeLog(EVENTS);
    const db = new DatabaseSync(path);
    db.prepare("UPDATE events SET data = '{oops' WHERE id = ?").run(
      hex32("b1"),
    );
    db.close();
    const opened = openLog(path);
    if (!opened.ok) throw new Error("could not open the test log");
    let reads = 0;
    const result = await exportEvents(opened.value.reader, () => {
      reads += 1;
      return Promise.resolve({ ok: true, value: [] });
    });
    opened.value.close();
    expect(result).toEqual({
      ok: false,
      error: { kind: "bad_data", id: hex32("b1") },
    });
    expect(reads).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------------------

function sink() {
  const out = {
    text: "",
    write(chunk: string): boolean {
      out.text += chunk;
      return true;
    },
  };
  return out;
}

const GH_OK = JSON.stringify([{ number: 7, headRefName: "feat/first" }]);

async function flightExport(
  argv: readonly string[],
  gh: CommandResult | "hang" = {
    kind: "exited",
    code: 0,
    stdout: GH_OK,
    stderr: "",
  },
  cancel?: AbortController,
) {
  const stdout = sink();
  const stderr = sink();
  const calls: { file: string; args: readonly string[] }[] = [];
  const run: CommandRunner = (file, args, _input, runSignal) => {
    calls.push({ file, args });
    if (gh !== "hang") return Promise.resolve(gh);
    return new Promise((_resolve, reject) => {
      runSignal.addEventListener("abort", () => {
        reject(new Error("aborted"));
      });
      // Ctrl-C while gh runs.
      cancel?.abort();
    });
  };
  const code = await runCli(argv, {
    env: { XDG_STATE_HOME: join(tempDir(), "state") },
    stdout,
    stderr,
    fetch: () => Promise.reject(new Error("no request may be sent")),
    run,
    signal: cancel?.signal,
  });
  return { code, stdout: stdout.text, stderr: stderr.text, calls };
}

describe("flight export", () => {
  test("writes the file, says what it did, and leaves nothing else in its folder", async () => {
    const dir = tempDir();
    const out = join(dir, "events.jsonl");
    const run = await flightExport(["export", out, "--log", makeLog(EVENTS)]);
    expect(run.code).toBe(0);
    expect(run.calls).toEqual([
      {
        file: "gh",
        args: [
          "pr",
          "list",
          "--repo",
          "richardkdrew/flight-recorder",
          "--state",
          "all",
          "--limit",
          "1000",
          "--json",
          "number,headRefName",
        ],
      },
    ]);
    expect(run.stdout).toBe(
      [
        `wrote 5 events from 2 deliveries of flight-recorder to ${out}`,
        "removed private detail from 1 of 3 friction notes",
        "no pull request for 3 events",
        "nothing is committed: read it, then commit it yourself",
        "",
      ].join("\n"),
    );
    expect(readdirSync(dir)).toEqual(["events.jsonl"]);
    expect(readFileSync(out, "utf8").split("\n")).toHaveLength(6);
  });

  test.each([
    [["export"], "export takes one file"],
    [["export", "a", "b"], "export takes one file"],
    [
      ["export", "a", "--since", "2026-11-01"],
      "only retro and propose take --since",
    ],
    [["export", "a", "--json"], "Unknown option '--json'"],
  ])("%j is a usage error", async (argv, message) => {
    const run = await flightExport(argv);
    expect(run.code).toBe(2);
    expect(run.stderr).toContain(message);
    expect(run.calls).toEqual([]);
  });

  test.each<[string, CommandResult, string]>([
    ["not found", { kind: "not_found" }, "gh, the GitHub CLI, was not found"],
    [
      "exits non-zero",
      { kind: "exited", code: 4, stdout: "", stderr: "\nauth needed\n" },
      "gh exited with code 4: auth needed",
    ],
    [
      "prints no JSON",
      { kind: "exited", code: 0, stdout: "nope", stderr: "" },
      "other than JSON",
    ],
    [
      "prints a number of zero",
      {
        kind: "exited",
        code: 0,
        stdout: '[{"number":0,"headRefName":"a/b"}]',
        stderr: "",
      },
      "other than a list of pull requests",
    ],
  ])(
    "when gh %s it stops, says why, and writes nothing",
    async (_name, gh, why) => {
      const dir = tempDir();
      const out = join(dir, "events.jsonl");
      const run = await flightExport(
        ["export", out, "--log", makeLog(EVENTS)],
        gh,
      );
      expect(run.code).toBe(1);
      expect(run.stderr).toMatch(
        /^stopped: could not read the pull requests: /,
      );
      expect(run.stderr).toContain(why);
      expect(run.stdout).toBe("");
      expect(readdirSync(dir)).toEqual([]);
    },
  );

  test("Ctrl-C while gh runs says it was cancelled, writes nothing and exits 130", async () => {
    const dir = tempDir();
    const out = join(dir, "events.jsonl");
    const cancel = new AbortController();
    const run = await flightExport(
      ["export", out, "--log", makeLog(EVENTS)],
      "hang",
      cancel,
    );
    expect(run.code).toBe(130);
    expect(run.stderr).toBe("stopped: cancelled\n");
    expect(existsSync(out)).toBe(false);
  });

  test("a folder that does not exist cannot be written: it says so and exits 1", async () => {
    const out = join(tempDir(), "missing", "events.jsonl");
    const run = await flightExport(["export", out, "--log", makeLog(EVENTS)]);
    expect(run.code).toBe(1);
    expect(run.stderr).toMatch(/^flight: could not write .*events\.jsonl: /);
    expect(run.stdout).toBe("");
  });

  test("a file that is a folder is not replaced, and no staging folder is left beside it", async () => {
    const dir = tempDir();
    const out = join(dir, "events.jsonl");
    mkdirSync(join(out, "inside"), { recursive: true });
    const run = await flightExport(["export", out, "--log", makeLog(EVENTS)]);
    expect(run.code).toBe(1);
    expect(readdirSync(dir)).toEqual(["events.jsonl"]);
  });

  test.each<[string, (log: string) => string]>([
    ["the log's own path", (log) => log],
    ["the log's path written another way", (log) => relative(".", log)],
    [
      "a link to the log",
      (log) => {
        const link = join(tempDir(), "link.db");
        symlinkSync(log, link);
        return link;
      },
    ],
    ["the log's -wal file", (log) => `${log}-wal`],
  ])(
    "a file that is %s is refused, the log's bytes are unchanged and gh is never run",
    async (_name, outOf) => {
      const log = makeLog(EVENTS);
      const before = readFileSync(log);
      const run = await flightExport(["export", outOf(log), "--log", log]);
      expect(run.code).toBe(1);
      expect(run.stderr).toMatch(
        /^flight: .* is the event log or one of its files; flight export writes to another file and has left it unchanged\n$/,
      );
      expect(run.stdout).toBe("");
      expect(run.calls).toEqual([]);
      expect(readFileSync(log).equals(before)).toBe(true);
    },
  );

  test("the default log is refused too when no --log is given", async () => {
    const state = join(tempDir(), "state");
    const log = join(state, "orc", "events.db");
    mkdirSync(dirname(log), { recursive: true });
    copyFileSync(makeLog(EVENTS), log);
    const before = readFileSync(log);
    const stderr = sink();
    const code = await runCli(["export", log], {
      env: { XDG_STATE_HOME: state },
      stdout: sink(),
      stderr,
      fetch: () => Promise.reject(new Error("no request may be sent")),
      run: () => Promise.reject(new Error("gh may not run")),
    });
    expect(code).toBe(1);
    expect(stderr.text).toContain("is the event log or one of its files");
    expect(readFileSync(log).equals(before)).toBe(true);
  });

  test("isLogFile tells the log and its files from another file beside it", () => {
    const log = makeLog(EVENTS);
    const yes = { ok: true, value: true };
    const no = { ok: true, value: false };
    expect(isLogFile(log, log)).toEqual(yes);
    expect(isLogFile(`${log}-shm`, log)).toEqual(yes);
    expect(isLogFile(`${log}-journal`, log)).toEqual(yes);
    expect(isLogFile(join(dirname(log), "events.jsonl"), log)).toEqual(no);
    expect(isLogFile(`${log}.jsonl`, log)).toEqual(no);
  });

  async function expectCannotCheck(out: string, code: string): Promise<void> {
    const run = await flightExport(["export", out, "--log", makeLog(EVENTS)]);
    expect(run.code).toBe(1);
    expect(run.stderr).toMatch(/^[^\n]*\n$/);
    expect(run.stderr).toContain(`flight: could not check ${out}: ${code}`);
    expect(run.stdout).toBe("");
    expect(run.calls).toEqual([]);
    expect(readdirSync(dirname(dirname(out)))).toHaveLength(1);
  }

  test.skipIf(IS_ROOT)(
    "a file under a folder that cannot be read is said on stderr, and gh is never run",
    () => expectCannotCheck(pathInLockedDir(), "EACCES"),
  );

  test("a file whose path runs through a file is said on stderr, and gh is never run", () =>
    expectCannotCheck(pathThroughFile(), "ENOTDIR"));

  test.skipIf(IS_ROOT)(
    "a log that cannot be checked is the path named, and the file that exists is unchanged",
    async () => {
      const out = join(tempDir(), "events.jsonl");
      writeFileSync(out, "an earlier export\n");
      const log = pathInLockedDir();
      const run = await flightExport(["export", out, "--log", log]);
      expect(run.code).toBe(1);
      expect(run.stderr).toContain(`flight: could not check ${log}: EACCES`);
      expect(run.calls).toEqual([]);
      expect(readFileSync(out, "utf8")).toBe("an earlier export\n");
    },
  );

  test("a log that is missing is said on stderr, and gh is never run", async () => {
    const out = join(tempDir(), "events.jsonl");
    const run = await flightExport([
      "export",
      out,
      "--log",
      join(tempDir(), "no.db"),
    ]);
    expect(run.code).toBe(1);
    expect(run.stderr).toContain("no event log at");
    expect(run.calls).toEqual([]);
  });
});
