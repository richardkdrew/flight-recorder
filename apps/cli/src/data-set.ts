// A published data set (ADR 0008, ADR 0016), as `flight export` writes it, read into an in-memory log for `flight prepare`
// (ADR 0010): every line checked against the published format, nothing written to disk.

import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import * as z from "zod";

import {
  FLIGHT_RECORDER_REPO,
  PUBLISHED_PROJECT,
  type Result,
} from "@flight/core";

import { DataSetEvent, eventsTable } from "./seed.ts";
import { wrapLog, type OpenLog } from "./sqlite-log.ts";

/** An event of orc's: the synthetic set's event, of Flight Recorder only, with its pull request. */
const OrcEvent = z.strictObject({
  ...DataSetEvent.shape,
  project: z.literal(PUBLISHED_PROJECT),
  pull_request: z
    .string()
    .startsWith(`https://github.com/${FLIGHT_RECORDER_REPO}/pull/`)
    .nullable(),
});

/** An event of the factory's, whose delivery is an outcome's name and whose source is what recorded it. */
const FactoryEvent = z.strictObject({
  ...OrcEvent.shape,
  type: z.string().regex(/^factory\.[a-z_]+\.[a-z_]+\.v\d+$/),
  delivery: z.string().nullable(),
  source: z.string(),
});

/** One line of the published data set, in the form of the log it was exported from. */
export const PublishedEvent = z.union([OrcEvent, FactoryEvent]);

export type PublishedEvent = z.infer<typeof PublishedEvent>;

export interface DataSet {
  /** The events, in file order, in a read-only in-memory log. */
  readonly log: OpenLog;
  readonly events: number;
  /** SHA-256 of the file's bytes, in lowercase hex. */
  readonly sha256: string;
}

export type DataSetFailure =
  | { readonly kind: "missing" }
  | { readonly kind: "unreadable"; readonly message: string }
  /** Counting every line from 1. */
  | { readonly kind: "bad_line"; readonly line: number }
  | { readonly kind: "empty" };

/** The lines of `text`, split on `\n`, without the empty text after a final newline. */
export function linesOf(text: string): string[] {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

/** The event on `line`, or null when it is not one of the published data set. */
export function parseLine(line: string): PublishedEvent | null {
  if (line.trim() === "") return null;
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  const parsed = PublishedEvent.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Reads the data set at `path` into a new in-memory log, which the caller closes. */
export function openDataSet(path: string): Result<DataSet, DataSetFailure> {
  let bytes: Buffer;
  try {
    if (!(statSync(path, { throwIfNoEntry: false })?.isFile() ?? false)) {
      return { ok: false, error: { kind: "missing" } };
    }
    bytes = readFileSync(path);
  } catch (error) {
    return {
      ok: false,
      error: {
        kind: "unreadable",
        message: error instanceof Error ? error.message : String(error),
      },
    };
  }
  const lines = linesOf(bytes.toString("utf8"));
  if (lines.length === 0) return { ok: false, error: { kind: "empty" } };

  const db = new DatabaseSync(":memory:");
  const bad = (line: number): Result<never, DataSetFailure> => {
    db.close();
    return { ok: false, error: { kind: "bad_line", line } };
  };
  const insert = eventsTable(db);
  for (const [i, line] of lines.entries()) {
    const parsed = parseLine(line);
    if (parsed === null) return bad(i + 1);
    // The log has no pull_request column, and the tools do not return it.
    const { pull_request: _pullRequest, ...event } = parsed;
    try {
      insert(event);
    } catch {
      // The table's UNIQUE id: the line repeats an earlier line's id.
      return bad(i + 1);
    }
  }
  db.exec("PRAGMA query_only = ON");
  return {
    ok: true,
    value: {
      log: wrapLog(db),
      events: lines.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    },
  };
}
