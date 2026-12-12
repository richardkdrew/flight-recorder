// Helpers for the flight-export acceptance tests: running `flight export` through runCli with a fake `gh`
// that records each call, a `fetch` that records any model request (there must be none), and no API key;
// and reading the file it writes.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { runCli } from "../apps/cli/src/cli.ts";
import type { Event } from "./fixtures/events.ts";
import { EXPORT_EVENTS, GH_PULL_REQUESTS } from "./fixtures/export.ts";
import { makeLog, stopwatch, tempDir } from "./support.ts";

/** What `gh` does in the fake runner: exits with a code and output, is not found, or never ends until aborted. */
export type Gh =
  | { readonly kind: "exited"; readonly code: number; readonly stdout: string; readonly stderr: string }
  | { readonly kind: "not_found" }
  | { readonly kind: "hang" };

export const ghPrints = (stdout: string): Gh => ({ kind: "exited", code: 0, stdout, stderr: "" });
export const GH_OK: Gh = ghPrints(GH_PULL_REQUESTS);

export type RunCall = { readonly file: unknown; readonly args: unknown; readonly signal: unknown };

export type ExportRun = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly runs: RunCall[];
  readonly fetches: string[];
  readonly seconds: number;
  readonly awakeSeconds: number;
};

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

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException("This operation was aborted", "AbortError");
}

/** Never settles until `signal` aborts; a timer keeps the test process alive meanwhile, for at most 150 seconds. */
function hang(signal: unknown): Promise<never> {
  return new Promise((_resolve, reject) => {
    const keepAlive = setTimeout(() => {}, 150_000);
    if (!(signal instanceof AbortSignal)) return;
    if (signal.aborted) {
      clearTimeout(keepAlive);
      reject(abortReason(signal));
      return;
    }
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(keepAlive);
        reject(abortReason(signal));
      },
      { once: true },
    );
  });
}

/** An environment with a home and a state folder of its own, and no ANTHROPIC_API_KEY. */
export function exportEnv(dir: string): Record<string, string> {
  return { HOME: join(dir, "home"), XDG_STATE_HOME: join(dir, "state"), PATH: process.env.PATH ?? "" };
}

/** Runs `flight <argv>` through runCli with the fake `gh` and a `fetch` that records and refuses every request. */
export async function flightExport(argv: string[], options: { env: Record<string, string>; gh?: Gh }): Promise<ExportRun> {
  const stdout = collector();
  const stderr = collector();
  const runs: RunCall[] = [];
  const fetches: string[] = [];
  const gh = options.gh ?? GH_OK;
  const deps = {
    env: options.env,
    stdout,
    stderr,
    fetch: async (input: unknown): Promise<Response> => {
      const url = input instanceof Request ? input.url : String(input);
      fetches.push(url);
      throw new Error(`acceptance: flight export sent a request to ${url}`);
    },
    run: async (file: unknown, args: unknown, _input: unknown, signal: unknown) => {
      runs.push({ file, args: Array.isArray(args) ? [...args] : args, signal });
      if (gh.kind === "hang") return hang(signal);
      return gh;
    },
  };
  const watch = stopwatch();
  try {
    const code = await runCli(argv, deps as never);
    return { code, stdout: stdout.text, stderr: stderr.text, runs, fetches, ...watch.stop() };
  } finally {
    watch.stop();
  }
}

/** A log of `events` in a folder of its own, an environment with no API key, and a path for the export. */
export function exportSetup(events: readonly Event[] = EXPORT_EVENTS): {
  dir: string;
  log: string;
  out: string;
  env: Record<string, string>;
} {
  const dir = tempDir();
  const log = makeLog(join(dir, "log", "events.db"), events);
  // The export's folder exists, as data/published/ would; the export writes only the file.
  mkdirSync(join(dir, "published"));
  return { dir, log, out: join(dir, "published", "events.jsonl"), env: exportEnv(dir) };
}

/** Runs `flight export <out> --log <log>`. */
export function exportTo(out: string, log: string, options: { env: Record<string, string>; gh?: Gh }): Promise<ExportRun> {
  return flightExport(["export", out, "--log", log], options);
}

/** A short account of a run, for assertion messages. */
export function showE(run: ExportRun): string {
  const calls = run.runs.map((r) => `${String(r.file)} ${JSON.stringify(r.args)}`).join("\n");
  return `exit ${run.code}, ${run.fetches.length} request(s) to the network, ${run.runs.length} command(s) run\n${calls}\n--- stdout ---\n${run.stdout}\n--- stderr ---\n${run.stderr}`;
}

export type Line = Record<string, unknown>;

/** The export's text, which must exist. */
export function exported(out: string, run?: ExportRun): string {
  assert.ok(existsSync(out), `flight export wrote no file at ${out}${run ? `\n${showE(run)}` : ""}`);
  return readFileSync(out, "utf8");
}

/** The export's lines, without the final newline. */
export function exportedLines(out: string, run?: ExportRun): string[] {
  const text = exported(out, run);
  assert.ok(text.endsWith("\n"), "the export does not end with a newline");
  return text.slice(0, -1).split("\n");
}

/** Each line of the export parsed. */
export function exportedEvents(out: string, run?: ExportRun): Line[] {
  return exportedLines(out, run).map((line, i) => {
    try {
      return JSON.parse(line) as Line;
    } catch (cause) {
      throw new Error(`line ${i + 1} of the export is not JSON: ${line}`, { cause });
    }
  });
}

/** `value` as JSON with no spaces and its keys sorted at every level. */
export function canonical(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v !== null && typeof v === "object") {
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, sort((v as Record<string, unknown>)[k])]),
      );
    }
    return v;
  };
  return JSON.stringify(sort(value));
}

/** Every file under `dir`, as paths relative to it. */
export function filesUnder(dir: string): string[] {
  const found: string[] = [];
  const walk = (d: string): void => {
    for (const name of readdirSync(d)) {
      const path = join(d, name);
      if (statSync(path).isDirectory()) walk(path);
      else found.push(relative(dir, path));
    }
  };
  walk(dir);
  return found.sort();
}
