// The curated export (ADR 0008): Flight Recorder's own events from the log, in the format of
// `data/synthetic/events.jsonl`, with the project as its name, private detail in friction notes replaced by
// markers, and each event linked to its pull request. The core selects, filters and links; the CLI reads the
// pull requests through `gh` and writes the file.

import * as z from "zod";

import { projectMatches, type LogReader } from "./log.ts";
import { removePrivateDetail } from "./private-detail.ts";
import { logProjectNames } from "./propose.ts";
import type { Result } from "./result.ts";

/** The one project the export publishes, by its last path segment. */
export const PUBLISHED_PROJECT = "flight-recorder";

/** Flight Recorder's repository on GitHub, where each change's pull request is. */
export const FLIGHT_RECORDER_REPO = "richardkdrew/flight-recorder";

/** A pull request as `gh pr list --json number,headRefName` gives it, once the CLI has checked it. */
export interface PullRequest {
  readonly number: number;
  readonly headRefName: string;
}

/** What the export writes, and the counts its summary prints. */
export interface Exported {
  /** One JSON object per event, with no newline, in the log's order. */
  readonly lines: readonly string[];
  readonly events: number;
  /** Distinct deliveries among the exported events. */
  readonly deliveries: number;
  /** Friction notes exported. */
  readonly notes: number;
  /** Friction notes whose text the filter changed. */
  readonly notesChanged: number;
  /** Events whose `pull_request` is null. */
  readonly unlinked: number;
}

export type ExportFailure<F> =
  | { readonly kind: "empty" }
  | { readonly kind: "bad_data"; readonly id: string }
  | { readonly kind: "pull_requests"; readonly error: F };

/** Every event of the published project, in the log's order. */
const EXPORT_SQL = `
SELECT seq, id, time, julianday(time) AS jd, type, project, change, delivery, source, data
  FROM events
 WHERE ${projectMatches(1)}
 ORDER BY seq`;

const ExportRow = z.object({
  seq: z.number(),
  id: z.string(),
  time: z.string(),
  jd: z.number().nullable(),
  type: z.string(),
  project: z.string(),
  change: z.string().nullable(),
  delivery: z.string().nullable(),
  source: z.string(),
  data: z.string(),
});

type ExportRow = z.infer<typeof ExportRow>;

const FRICTION_NOTE = "orc.friction.noted.v1";

const MS_PER_DAY = 86_400_000;

/** The address of pull request `n` on Flight Recorder's repository, built from its number alone. */
export function pullRequestUrl(n: number): string {
  return `https://github.com/${FLIGHT_RECORDER_REPO}/pull/${String(n)}`;
}

/** Each change's one pull request: the one whose head branch, after its first `/`, is the change's name. */
function pullRequestsByChange(
  pullRequests: readonly PullRequest[],
): Map<string, number | null> {
  const byChange = new Map<string, number | null>();
  for (const pr of pullRequests) {
    const slash = pr.headRefName.indexOf("/");
    if (slash === -1) continue;
    const change = pr.headRefName.slice(slash + 1);
    // Two pull requests on the same branch cannot be told apart, so neither is linked.
    byChange.set(change, byChange.has(change) ? null : pr.number);
  }
  return byChange;
}

/**
 * The delivery each event falls under: its own, or for an event with no delivery, the delivery of the same
 * project (as the log holds it) whose latest event at or before it, by time then `seq`, is the latest; that
 * is the delivery of the latest event with one at or before it. Null when there is none.
 */
function ownersOf(rows: readonly ExportRow[]): Map<string, string | null> {
  const owners = new Map<string, string | null>();
  const timed = rows
    .flatMap((r) =>
      r.jd === null ? [] : [{ row: r, ms: Math.round(r.jd * MS_PER_DAY) }],
    )
    .sort((a, b) => a.ms - b.ms || a.row.seq - b.row.seq);
  const latest = new Map<string, string>();
  for (const { row } of timed) {
    if (row.delivery !== null) latest.set(row.project, row.delivery);
    else owners.set(row.id, latest.get(row.project) ?? null);
  }
  for (const row of rows) {
    if (row.delivery !== null) owners.set(row.id, row.delivery);
  }
  return owners;
}

/** `value` with the keys of every object in it sorted, as the synthetic data set is written. */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, sortKeys(v)]),
    );
  }
  return value;
}

const NoteData = z.looseObject({ note: z.string() });

/**
 * The published data set's lines. The log is read first, so `pullRequests` (the CLI's `gh pr list`) is called
 * only when it holds an event of Flight Recorder whose data all parse.
 */
export async function exportEvents<F>(
  log: LogReader,
  pullRequests: () => Promise<Result<readonly PullRequest[], F>>,
): Promise<Result<Exported, ExportFailure<F>>> {
  const rows = (await log.all(EXPORT_SQL, [PUBLISHED_PROJECT])).map((r) =>
    ExportRow.parse(r),
  );
  if (rows.length === 0) return { ok: false, error: { kind: "empty" } };

  const data = new Map<string, unknown>();
  for (const row of rows) {
    try {
      data.set(row.id, JSON.parse(row.data));
    } catch {
      return { ok: false, error: { kind: "bad_data", id: row.id } };
    }
  }

  // Every other project's name in the whole log; Flight Recorder's own is published anyway.
  const projects = (await logProjectNames(log)).filter(
    (n) => n !== PUBLISHED_PROJECT,
  );

  const listed = await pullRequests();
  if (!listed.ok) {
    return { ok: false, error: { kind: "pull_requests", error: listed.error } };
  }
  const byChange = pullRequestsByChange(listed.value);

  // Each delivery's change, from the first of its events that names one.
  const changes = new Map<string, string>();
  for (const row of rows) {
    if (row.delivery !== null && row.change !== null) {
      if (!changes.has(row.delivery)) changes.set(row.delivery, row.change);
    }
  }
  const owners = ownersOf(rows);

  let notes = 0;
  let notesChanged = 0;
  let unlinked = 0;
  const lines = rows.map((row) => {
    let value = data.get(row.id);
    if (row.type === FRICTION_NOTE) {
      notes += 1;
      const parsed = NoteData.safeParse(value);
      if (parsed.success) {
        const note = removePrivateDetail(parsed.data.note, projects);
        if (note !== parsed.data.note) notesChanged += 1;
        value = { ...parsed.data, note };
      }
    }
    const owner = owners.get(row.id) ?? null;
    const change = owner === null ? undefined : changes.get(owner);
    const number = change === undefined ? null : (byChange.get(change) ?? null);
    if (number === null) unlinked += 1;
    return JSON.stringify(
      sortKeys({
        change: row.change,
        data: value,
        delivery: row.delivery,
        id: row.id,
        project: PUBLISHED_PROJECT,
        pull_request: number === null ? null : pullRequestUrl(number),
        source: row.source,
        time: row.time,
        type: row.type,
      }),
    );
  });

  return {
    ok: true,
    value: {
      lines,
      events: rows.length,
      deliveries: new Set(rows.flatMap((r) => r.delivery ?? [])).size,
      notes,
      notesChanged,
      unlinked,
    },
  };
}
