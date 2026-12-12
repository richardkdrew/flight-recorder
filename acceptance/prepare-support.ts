// Helpers for the flight-prepare acceptance tests: writing a published data set, running `flight prepare`
// through runCli with a replay of the model (and Ctrl-C), reading the file it writes, and working out from the
// data set's own lines what each citation's link must be.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { runCli } from "../apps/cli/src/cli.ts";
import type { Event } from "./fixtures/events.ts";
import { ALL_REPLIES, jsonl, PREPARE_LINES, type PublishedLine } from "./fixtures/prepare.ts";
import type { Reply } from "./fixtures/replies.ts";
import { userText } from "./retro-support.ts";
import { API_KEY, flight, makeLog, replay, tempDir, type Request } from "./support.ts";

export const USAGE_LINE = "flight prepare <data set> <file>";
export const SECOND_LINE = "nothing is published: read it, then copy it to the site's repository yourself";

export type PrepareRun = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly requests: Request[];
  readonly seconds: number;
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

/** An environment with a key, and a home and a state folder of its own (so no default log is there). */
export function prepareEnv(dir: string, key = true): Record<string, string> {
  const env: Record<string, string> = { HOME: join(dir, "home"), XDG_STATE_HOME: join(dir, "state"), PATH: process.env.PATH ?? "" };
  if (key) env.ANTHROPIC_API_KEY = API_KEY;
  return env;
}

/**
 * A data set in a `site/data` folder of its own and a path for the prepared file in a separate `prepared` folder,
 * which exists. `content` is the data set's text; by default the fixture's 11 events.
 */
export function prepareSetup(content: string = jsonl(PREPARE_LINES)): {
  dir: string;
  dataSet: string;
  out: string;
  env: Record<string, string>;
} {
  const dir = tempDir();
  mkdirSync(join(dir, "site", "data"), { recursive: true });
  mkdirSync(join(dir, "prepared"));
  const dataSet = join(dir, "site", "data", "events.jsonl");
  writeFileSync(dataSet, content);
  return { dir, dataSet, out: join(dir, "prepared", "answers.json"), env: prepareEnv(dir) };
}

export type PrepareOptions = {
  readonly env: Record<string, string>;
  readonly replies?: readonly Reply[];
  readonly limits?: Record<string, number>;
  /** Aborts deps.signal, as Ctrl-C does, once this many requests have reached the model. */
  readonly abortAfterRequests?: number;
};

/** Runs `flight <argv>` through runCli with a replay of `replies` (by default a full run's) as the model. */
export async function flightPrepare(argv: string[], options: PrepareOptions): Promise<PrepareRun> {
  const model = replay(options.replies ?? ALL_REPLIES);
  const stdout = collector();
  const stderr = collector();
  const deps: Record<string, unknown> = { env: options.env, stdout, stderr, fetch: model.fetch };
  if (options.limits) deps.limits = options.limits;
  let watcher: ReturnType<typeof setInterval> | undefined;
  if (options.abortAfterRequests !== undefined) {
    const controller = new AbortController();
    deps.signal = controller.signal;
    const n = options.abortAfterRequests;
    watcher = setInterval(() => {
      if (model.requests.length >= n) {
        clearInterval(watcher);
        // Give the request a moment to start waiting, as a person pressing Ctrl-C would.
        setTimeout(() => controller.abort(), 50);
      }
    }, 10);
  }
  const started = performance.now();
  try {
    const code = await runCli(argv, deps as never);
    const seconds = (performance.now() - started) / 1000;
    return { code, stdout: stdout.text, stderr: stderr.text, requests: model.requests, seconds };
  } finally {
    if (watcher) clearInterval(watcher);
  }
}

/** Runs `flight prepare <dataSet> <out>`. */
export function prepareTo(dataSet: string, out: string, options: PrepareOptions): Promise<PrepareRun> {
  return flightPrepare(["prepare", dataSet, out], options);
}

/** A short account of a run, for assertion messages. */
export function showR(run: PrepareRun): string {
  return `exit ${run.code}, ${run.requests.length} model call(s)\n--- stdout ---\n${run.stdout}\n--- stderr ---\n${run.stderr}`;
}

export type Prepared = Record<string, unknown> & {
  answers?: unknown;
  dataSet?: unknown;
  format?: unknown;
  model?: unknown;
  prompts?: unknown;
  retro?: unknown;
};

/** The prepared file's text, which must exist. */
export function preparedText(out: string, run?: PrepareRun): string {
  assert.ok(existsSync(out), `flight prepare wrote no file at ${out}${run ? `\n${showR(run)}` : ""}`);
  return readFileSync(out, "utf8");
}

/** The prepared file, parsed; it must be one JSON object. */
export function readPrepared(out: string, run?: PrepareRun): Prepared {
  const text = preparedText(out, run);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    throw new Error(`the prepared file is not JSON:\n${text.slice(0, 2000)}`, { cause });
  }
  assert.ok(value !== null && typeof value === "object" && !Array.isArray(value), "the prepared file is not one JSON object");
  return value as Prepared;
}

/** Runs a full, successful `flight prepare` over the fixture's data set and returns the run and the file. */
export async function preparedRun(): Promise<{ run: PrepareRun; prepared: Prepared; dataSet: string; out: string; dir: string }> {
  const { dir, dataSet, out, env } = prepareSetup();
  const run = await prepareTo(dataSet, out, { env });
  assert.equal(run.code, 0, `flight prepare should exit 0\n${showR(run)}`);
  return { run, prepared: readPrepared(out, run), dataSet, out, dir };
}

export type Citation = Record<string, unknown>;
export type Where = { readonly where: string; readonly citation: unknown };

/** Every citation in the file, in `answers` and in the retro's causes and what went well, with where it is. */
export function citationsIn(prepared: Prepared): Where[] {
  const found: Where[] = [];
  const answers = Array.isArray(prepared.answers) ? prepared.answers : [];
  answers.forEach((a, i) => {
    const cites = (a as { cites?: unknown }).cites;
    if (Array.isArray(cites)) cites.forEach((c, j) => found.push({ where: `answers[${i}].cites[${j}]`, citation: c }));
  });
  const retro = (prepared.retro ?? {}) as { causes?: unknown; wentWell?: unknown };
  for (const key of ["causes", "wentWell"] as const) {
    const items = retro[key];
    if (!Array.isArray(items)) continue;
    items.forEach((item, i) => {
      const cites = (item as { cites?: unknown }).cites;
      if (Array.isArray(cites)) cites.forEach((c, j) => found.push({ where: `retro.${key}[${i}].cites[${j}]`, citation: c }));
    });
  }
  return found;
}

/** The link a citation of `id` must carry, worked out from the data set's lines alone; null for an id in none. */
export function hrefFor(lines: readonly PublishedLine[], id: string): string | null {
  if (lines.some((l) => l.id === id)) return `/timeline/#${id}`;
  let earliest: { ms: number; index: number; id: string } | null = null;
  lines.forEach((l, index) => {
    if (l.delivery !== id) return;
    const ms = Date.parse(l.time);
    if (earliest === null || ms < earliest.ms || (ms === earliest.ms && index < earliest.index)) earliest = { ms, index, id: l.id };
  });
  return earliest === null ? null : `/timeline/#${(earliest as { id: string }).id}`;
}

/** `{ href, id }` for each id, as the file must hold it. */
export function citationsFor(lines: readonly PublishedLine[], ids: readonly string[]): { href: string | null; id: string }[] {
  return ids.map((id) => ({ href: hrefFor(lines, id), id }));
}

/** The data set's lines parsed from its text. */
export function linesOf(text: string): PublishedLine[] {
  return text
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as PublishedLine);
}

/** The data set's events as a log's rows, without `pull_request`. */
export function eventsOf(lines: readonly PublishedLine[]): Event[] {
  return lines.map((l) => ({
    id: l.id,
    time: l.time,
    type: l.type,
    project: l.project,
    change: l.change,
    delivery: l.delivery,
    source: l.source,
    data: l.data,
  }));
}

/** A SQLite log of the data set's events, in file order, in a folder of its own. */
export function logOf(lines: readonly PublishedLine[]): { log: string; env: Record<string, string> } {
  const dir = tempDir();
  return { log: makeLog(join(dir, "events.db"), eventsOf(lines)), env: prepareEnv(dir) };
}

const isRecordLine = (line: string): boolean => line.startsWith("flight: model=");

/** The line `flight <command>` prints on stderr for its failure: its first stderr line that is not the record line. */
function failureLineOf(stderr: string): string {
  const line = stderr.split("\n").find((l) => l.trim() !== "" && !isRecordLine(l));
  assert.ok(line !== undefined, `the comparison run printed no failure line on stderr:\n${stderr}`);
  return line;
}

/** The line `flight ask "<question>"` prints for its failure, on a log of the same events with the same replies. */
export async function askFailureLine(
  lines: readonly PublishedLine[],
  question: string,
  replies: readonly Reply[],
  limits?: Record<string, number>,
): Promise<string> {
  const { log, env } = logOf(lines);
  const run = await flight(["ask", question, "--log", log], limits ? { env, replies, limits } : { env, replies });
  assert.notEqual(run.code, 0, `the comparison flight ask should fail\n${run.stderr}`);
  return failureLineOf(run.stderr);
}

/**
 * The line `flight retro` prints for its failure, on a log of the same events with the same reply. Since `flight
 * retro` sends a withheld reply or one not in the expected form once more (AC79, docs/specs/retro-facts.md), the
 * replies are served twice, so its retry fails as its first request did; a failure that is not retried uses one.
 */
export async function retroFailureLine(
  lines: readonly PublishedLine[],
  replies: readonly Reply[],
  limits?: Record<string, number>,
): Promise<string> {
  const { log, env } = logOf(lines);
  const served = [...replies, ...replies];
  const run = await flight(["retro", "--log", log], limits ? { env, replies: served, limits } : { env, replies: served });
  assert.notEqual(run.code, 0, `the comparison flight retro should fail\n${run.stderr}`);
  return failureLineOf(run.stderr);
}

/** The text of the request's user messages. */
export function requestText(request: Request): string {
  return userText(request);
}

/** The question as `flight ask` puts it in a request. */
export function delimited(question: string): string {
  return `<question>\n${question}\n</question>`;
}

/** Every file and folder under `dir`, as paths relative to it. */
export function entriesUnder(dir: string): string[] {
  return (readdirSync(dir, { recursive: true }) as string[]).map(String).sort();
}
