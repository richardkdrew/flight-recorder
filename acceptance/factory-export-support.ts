// Helpers for outcome 003's acceptance tests: a factory log where the factory keeps it, `flight export` on it with no
// `--log` and a `gh` that is not there, and what `flight retro` sends the model on the same log.

import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import type { Event } from "./fixtures/events.ts";
import { notEnoughData } from "./fixtures/replies.ts";
import { exportedEvents, exportEnv, flightExport, showE, type ExportRun, type Gh, type Line } from "./export-support.ts";
import { retroEvents } from "./free-text-support.ts";
import { envFor, flight, makeLog, show, tempDir } from "./support.ts";

export const NO_GH: Gh = { kind: "not_found" };

export type Place = { readonly dir: string; readonly log: string; readonly out: string; readonly env: Record<string, string> };

/** `events` in the factory's log at its default path, and a folder for the export. */
export function factoryPlace(events: readonly Event[]): Place {
  const dir = tempDir();
  const env = exportEnv(dir);
  const log = makeLog(join(dir, "state", "factory", "events.db"), events);
  mkdirSync(join(dir, "published"));
  return { dir, log, out: join(dir, "published", "events.jsonl"), env };
}

/** What `flight export <out>` writes with no `--log`; fails unless it exits 0, runs no command and sends no request. */
export async function exportByDefault(place: Place): Promise<{ run: ExportRun; lines: Line[] }> {
  const run = await flightExport(["export", place.out], { env: place.env, gh: NO_GH });
  assert.equal(run.code, 0, showE(run));
  assert.equal(run.runs.length, 0, `it ran a command\n${showE(run)}`);
  assert.equal(run.fetches.length, 0, `it sent a request\n${showE(run)}`);
  return { run, lines: exportedEvents(place.out, run) };
}

/** The lines the export writes from a factory log of `events`. */
export const exportOf = async (events: readonly Event[]): Promise<Line[]> => (await exportByDefault(factoryPlace(events))).lines;

/** The data of each line, by its event's id. */
export const dataById = (lines: readonly Line[]): Map<string, unknown> => new Map(lines.map((l) => [String(l.id), l.data]));

/** The data of each event `flight retro` sends the model on the log at `place`, by the event's id. */
export async function sentByRetro(place: Place): Promise<Map<string, unknown>> {
  const env = envFor(join(place.dir, "home"), join(place.dir, "state"));
  const run = await flight(["retro"], { env, replies: [notEnoughData("nothing: this run only reads what was sent")] });
  assert.equal(run.code, 0, show(run));
  assert.equal(run.requests.length, 1, show(run));
  return retroEvents(run.requests[0]!);
}
