// What the CLI's tests share: temporary logs, and a run of `flight` against a replay of recorded replies.

import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, onTestFinished, vi } from "vitest";

import { runCli, type CliDeps } from "../src/cli.ts";
import { loadDataSet, seed, type DataSetEvent } from "../src/seed.ts";
import { replay, type Sent } from "./replay.ts";

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

export function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "flight-test-")));
  made.push(dir);
  return dir;
}

/** Root reads through permissions, so `pathInLockedDir()`'s folder would not stop it. */
export const IS_ROOT = process.getuid?.() === 0;

/** A path under a folder that cannot be read until the test ends, alone in a new temporary folder. */
export function pathInLockedDir(): string {
  const dir = join(tempDir(), "locked");
  mkdirSync(dir);
  chmodSync(dir, 0o000);
  onTestFinished(() => {
    chmodSync(dir, 0o700);
  });
  return join(dir, "out.json");
}

/** A path that runs through a file, alone in a new temporary folder. */
export function pathThroughFile(): string {
  const file = join(tempDir(), "notes.txt");
  writeFileSync(file, "notes\n");
  return join(file, "out.json");
}

/**
 * Makes `dir` the Anthropic SDK's config folder, where it looks for the Anthropic CLI's sign-in, and unsets the
 * variables that would pick another profile or a federation config. The SDK reads them from `process.env`.
 */
export function useConfigDir(dir: string): void {
  vi.stubEnv("ANTHROPIC_CONFIG_DIR", dir);
  vi.stubEnv("ANTHROPIC_PROFILE", undefined);
  vi.stubEnv("ANTHROPIC_FEDERATION_RULE_ID", undefined);
  vi.stubEnv("ANTHROPIC_ORGANIZATION_ID", undefined);
}

// Every test starts with an empty config folder, so no test finds the owner's own sign-in.
const emptyConfigDir = tempDir();
beforeEach(() => {
  useConfigDir(emptyConfigDir);
});

/** The access token of `signInConfigDir()`'s sign-in. */
export const ACCESS_TOKEN = "sk-ant-oat-test-not-a-real-token";

/** A config folder holding an `ant auth login` sign-in to the default profile, with a token that never expires. */
export function signInConfigDir(): string {
  const dir = tempDir();
  mkdirSync(join(dir, "configs"));
  mkdirSync(join(dir, "credentials"));
  writeFileSync(
    join(dir, "configs", "default.json"),
    JSON.stringify({ version: "1.0", authentication: { type: "user_oauth" } }),
  );
  const credentials = join(dir, "credentials", "default.json");
  writeFileSync(
    credentials,
    JSON.stringify({
      version: "1.0",
      type: "oauth_token",
      access_token: ACCESS_TOKEN,
    }),
  );
  // The SDK refuses a credentials file that others can read or write.
  chmodSync(credentials, 0o600);
  return dir;
}

/** A new log holding `events`, written as `flight seed` writes one. */
export function makeLog(events: readonly DataSetEvent[]): string {
  const path = join(tempDir(), "events.db");
  const result = seed(path, events);
  if (!result.ok)
    throw new Error(`could not write a test log: ${result.error.kind}`);
  return path;
}

/** A new log holding the synthetic data set. */
export function syntheticLog(): string {
  return makeLog(loadDataSet());
}

export const hex32 = (prefix: string): string => prefix.padEnd(32, "0");

/** An event for a test log; ids are 32 hex characters, padded from the prefix given. */
export function event(
  id: string,
  fields: Partial<DataSetEvent> = {},
): DataSetEvent {
  return {
    id: hex32(id),
    time: "2026-11-01T09:00:00+00:00",
    type: "orc.friction.noted.v1",
    project: "/Users/someone/Work/alpha-shop",
    change: null,
    delivery: null,
    source: "orc@" + "1".repeat(40),
    data: { note: "a note" },
    ...fields,
  };
}

/**
 * An event of the factory's, its type without `factory.`: about task 7 of alpha-shop's 001-x on 2026-12-01 at
 * `HH:MM`, unless `fields` say otherwise.
 */
export function factoryEvent(
  id: string,
  time: string,
  type: string,
  data: Record<string, unknown> = {},
  fields: Partial<DataSetEvent> = {},
): DataSetEvent {
  return event(id, {
    time: `2026-12-01T${time}:00+00:00`,
    type: `factory.${type}`,
    change: "7",
    delivery: "001-x",
    source: "/factory",
    data,
    ...fields,
  });
}

export interface Run {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly sent: readonly Sent[];
  /** The headers of every request the replay received, names in lower case. */
  readonly headers: readonly Readonly<Record<string, string>>[];
}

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

export const API_KEY = "sk-ant-test-not-a-real-key";

/** Runs `flight` with `argv` against a replay of `responses`, with a key and a state folder of its own. */
export async function flight(
  argv: readonly string[],
  responses: readonly Record<string, unknown>[] = [],
  options: Partial<
    Pick<CliDeps, "env" | "limits" | "signal" | "stderrIsTerminal">
  > = {},
): Promise<Run> {
  const model = replay(responses);
  const headers: Record<string, string>[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    const merged = new Headers(input instanceof Request ? input.headers : {});
    new Headers(init?.headers).forEach((value, name) => {
      merged.set(name, value);
    });
    headers.push(Object.fromEntries(merged.entries()));
    return model.fetch(input, init);
  };
  const stdout = sink();
  const stderr = sink();
  const code = await runCli(argv, {
    env: options.env ?? {
      ANTHROPIC_API_KEY: API_KEY,
      XDG_STATE_HOME: join(tempDir(), "state"),
    },
    stdout,
    stderr,
    fetch,
    limits: options.limits,
    signal: options.signal,
    stderrIsTerminal: options.stderrIsTerminal,
  });
  return {
    code,
    stdout: stdout.text,
    stderr: stderr.text,
    sent: model.sent,
    headers,
  };
}
