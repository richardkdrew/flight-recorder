// Helpers for the cli-sign-in acceptance tests (AC105, AC106): an Anthropic CLI sign-in in a config folder of the
// test's own, a replay `fetch` that also keeps every request's headers, and one good run of each of
// `flight ask`, `flight retro`, `flight propose` and `flight prepare`, with and without ANTHROPIC_API_KEY.
//
// The SDK reads the sign-in through the test process's own environment, so a test points
// process.env.ANTHROPIC_CONFIG_DIR at its folder before each run (support.ts has already deleted
// ANTHROPIC_PROFILE, ANTHROPIC_FEDERATION_RULE_ID and ANTHROPIC_ORGANIZATION_ID). Each file runs in its own process.

import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { runCli } from "../apps/cli/src/cli.ts";
import { D1, E2 } from "./fixtures/events.ts";
import { ALL_REPLIES } from "./fixtures/prepare.ts";
import { GOOD, RETRO_REPLY, proposalReply } from "./fixtures/propose.ts";
import { answer, toolUse, type Reply } from "./fixtures/replies.ts";
import { DETAIL_EVENTS } from "./fixtures/retro.ts";
import { prepareSetup } from "./prepare-support.ts";
import { API_KEY, envFor, makeLog, replay, tempDir } from "./support.ts";

export { API_KEY };

/** The sign-in's access token, as `ant auth login` would leave it in credentials/default.json. */
export const ACCESS_TOKEN = "sk-ant-oat-acceptance-not-a-real-token";

export const NO_CREDENTIAL_LINE =
  "flight: ANTHROPIC_API_KEY is not set and there is no Anthropic CLI sign-in; set ANTHROPIC_API_KEY or run ant auth login";

/** A config folder holding a sign-in to the default profile, as the spec's test seams describe it. */
export function signInConfigDir(): string {
  const dir = tempDir();
  mkdirSync(join(dir, "configs"));
  mkdirSync(join(dir, "credentials"));
  writeFileSync(join(dir, "configs", "default.json"), JSON.stringify({ version: "1.0", authentication: { type: "user_oauth" } }));
  const credentials = join(dir, "credentials", "default.json");
  writeFileSync(
    credentials,
    JSON.stringify({ version: "1.0", type: "oauth_token", access_token: ACCESS_TOKEN }),
    { mode: 0o600 },
  );
  chmodSync(credentials, 0o600);
  return dir;
}

/** An empty config folder: no sign-in. */
export function emptyConfigDir(): string {
  return tempDir();
}

/** Makes `dir` the SDK's config folder for the runs that follow in this process. */
export function useConfigDir(dir: string): void {
  process.env.ANTHROPIC_CONFIG_DIR = dir;
  delete process.env.ANTHROPIC_PROFILE;
  delete process.env.ANTHROPIC_FEDERATION_RULE_ID;
  delete process.env.ANTHROPIC_ORGANIZATION_ID;
}

/** The environment without ANTHROPIC_API_KEY. */
export function withoutKey(env: Record<string, string>): Record<string, string> {
  const copy = { ...env };
  delete copy.ANTHROPIC_API_KEY;
  return copy;
}

/** One request the fake `fetch` received: its URL and its headers, names in lower case. */
export type Sent = { readonly url: string; readonly headers: Readonly<Record<string, string>> };

function headersOf(input: unknown, init: RequestInit | undefined): Record<string, string> {
  const merged = new Headers();
  if (input instanceof Request) input.headers.forEach((value, name) => merged.set(name, value));
  const raw = init?.headers as unknown;
  if (raw instanceof Headers) raw.forEach((value, name) => merged.set(name, value));
  else if (Array.isArray(raw)) for (const [name, value] of raw as [string, string][]) merged.set(name, String(value));
  else if (raw && typeof raw === "object") {
    for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
      if (value === undefined || value === null) continue;
      merged.set(name, String(value));
    }
  }
  const out: Record<string, string> = {};
  merged.forEach((value, name) => (out[name.toLowerCase()] = value));
  return out;
}

/** The replay of support.ts, keeping each request's URL and headers before it serves the reply. */
function headerReplay(replies: readonly Reply[]) {
  const model = replay(replies);
  const sent: Sent[] = [];
  const fetch = async (input: unknown, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    sent.push({ url, headers: headersOf(input, init) });
    return model.fetch(input, init);
  };
  return { fetch, sent, requests: model.requests };
}

function collector() {
  const decoder = new TextDecoder();
  const sink = {
    text: "",
    write(chunk: unknown): boolean {
      sink.text += typeof chunk === "string" ? chunk : decoder.decode(chunk as Uint8Array);
      return true;
    },
  };
  return sink;
}

export type SignInRun = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  /** Every call of the fake `fetch`. */
  readonly sent: readonly Sent[];
  /** The requests that reached the Messages API. */
  readonly modelRequests: number;
};

/** Runs `flight <argv>` through runCli; `answer` is the line the owner types at `flight propose`'s question. */
export async function run(
  argv: string[],
  options: { env: Record<string, string>; replies: readonly Reply[]; answer?: string },
): Promise<SignInRun> {
  const model = headerReplay(options.replies);
  const stdout = collector();
  const stderr = collector();
  const deps: Record<string, unknown> = { env: options.env, stdout, stderr, fetch: model.fetch };
  if (options.answer !== undefined) {
    const typed = options.answer;
    deps.answer = async (): Promise<string | null> => typed;
  }
  const code = await runCli(argv, deps as never);
  return { code, stdout: stdout.text, stderr: stderr.text, sent: model.sent, modelRequests: model.requests.length };
}

export function showS(run: SignInRun): string {
  const headers = run.sent.map((s, i) => `  request ${String(i + 1)} ${s.url}: ${JSON.stringify(s.headers)}`).join("\n");
  return (
    `exit ${String(run.code)}, ${String(run.sent.length)} request(s)\n--- headers ---\n${headers}\n` +
    `--- stdout ---\n${run.stdout}\n--- stderr ---\n${run.stderr}`
  );
}

/** One command, ready to run: its arguments, its environment with a key, its replies, and what to do between runs. */
export type Command = {
  readonly name: "ask" | "retro" | "propose" | "prepare";
  readonly argv: string[];
  readonly env: Record<string, string>;
  readonly replies: readonly Reply[];
  readonly answer?: string;
  /** Run before each run, so two runs start alike (prepare removes the file the last run wrote). */
  readonly reset: () => void;
  /** For prepare: the file at <file>. */
  readonly out?: string;
};

/** A log of `events` in a folder of its own, with an environment whose default log path is empty. */
function logSetup(events?: Parameters<typeof makeLog>[1]): { log: string; env: Record<string, string> } {
  const dir = tempDir();
  const log = events ? makeLog(join(dir, "events.db"), events) : makeLog(join(dir, "events.db"));
  return { log, env: envFor(join(dir, "home"), join(dir, "state")) };
}

/** A good run of each command: a log that opens (or a good data set), and the replies that end it with exit 0. */
export function command(name: Command["name"]): Command {
  switch (name) {
    case "ask": {
      const { log, env } = logSetup();
      return {
        name,
        argv: ["ask", "How did the add-cart change go?", "--log", log],
        env,
        replies: [toolUse("read_delivery", { delivery: D1 }), answer("AC105-ASK: add-cart passed 12 checks and was accepted.", [E2, D1])],
        reset: () => {},
      };
    }
    case "retro": {
      const { log, env } = logSetup(DETAIL_EVENTS);
      return { name, argv: ["retro", "--log", log], env, replies: [RETRO_REPLY], reset: () => {} };
    }
    case "propose": {
      const { log, env } = logSetup(DETAIL_EVENTS);
      return {
        name,
        argv: ["propose", "--log", log],
        env,
        replies: [RETRO_REPLY, proposalReply(GOOD)],
        answer: "n",
        reset: () => {},
      };
    }
    case "prepare": {
      const setup = prepareSetup();
      return {
        name,
        argv: ["prepare", setup.dataSet, setup.out],
        env: setup.env,
        replies: ALL_REPLIES,
        reset: () => rmSync(setup.out, { force: true }),
        out: setup.out,
      };
    }
  }
}

export const COMMANDS: readonly Command["name"][] = ["ask", "retro", "propose", "prepare"];
