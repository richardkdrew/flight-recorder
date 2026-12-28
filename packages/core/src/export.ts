// The curated export (ADR 0008, ADR 0016): Flight Recorder's own events from the log, in the format of
// `data/synthetic/events.jsonl`, with the project as its name, private detail in their text replaced by markers, and
// each event linked to its pull request. The log chooses the catalogue: the factory's names each task's pull request,
// and the retro's filter reads every event; orc's needs the CLI to list them through `gh`, and only its friction notes
// are filtered. The core selects, filters and links, and the CLI writes the file.

import * as z from "zod";

import {
  chooseCatalogue,
  type Catalogue,
  type FactoryCatalogue,
} from "./catalogue.ts";
import { projectMatches, type LogReader } from "./log.ts";
import { FRICTION_NOTED } from "./orc-catalogue.ts";
import { filterText, isObject, removePrivateDetail } from "./private-detail.ts";
import { logProjectNames } from "./propose.ts";
import type { Result } from "./result.ts";
import { sortKeys } from "./sort-keys.ts";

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
  /** What the filter read, orc's friction notes or every event of the factory's, and how many of them it changed. */
  readonly filtered: {
    readonly what: "friction notes" | "events";
    readonly count: number;
    readonly changed: number;
  };
  /** Events whose `pull_request` is null. */
  readonly unlinked: number;
}

export type ExportFailure<F> =
  | { readonly kind: "empty" }
  | { readonly kind: "bad_data"; readonly id: string }
  | { readonly kind: "pull_requests"; readonly error: F };

/** Every event of the published project that the catalogue reads, in the log's order, its delivery as the log holds it. */
const exportSql = ({ events }: Catalogue): string => `
SELECT seq, id, time, julianday(time) AS jd, type, project, change, delivery, source, data
  FROM events
 WHERE ${projectMatches(1)}
   AND seq IN (SELECT seq FROM ${events})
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

/** An event to export, with its data parsed. */
interface ExportEvent extends ExportRow {
  readonly value: unknown;
}

/** How a log's events are published, which depends on whose log it is. */
interface Publishing {
  readonly what: Exported["filtered"]["what"];
  /** Whether the filter reads the event. */
  readonly isFiltered: (e: ExportEvent) => boolean;
  /** The data of an event the filter reads, as it is published. */
  readonly filter: (e: ExportEvent) => unknown;
  /** The number of the event's pull request; null when it has none, or more than one. */
  readonly pullRequestOf: (e: ExportEvent) => number | null;
}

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
function ownersOf(rows: readonly ExportEvent[]): Map<string, string | null> {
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

/** orc's log: its friction notes are filtered, and an event's pull request is its change's, by the branch's name. */
function orcPublishing(
  events: readonly ExportEvent[],
  projects: readonly string[],
  pullRequests: readonly PullRequest[],
): Publishing {
  const byChange = pullRequestsByChange(pullRequests);
  // Each delivery's change, from the first of its events that names one.
  const changes = new Map<string, string>();
  for (const e of events) {
    if (e.delivery !== null && e.change !== null) {
      if (!changes.has(e.delivery)) changes.set(e.delivery, e.change);
    }
  }
  const owners = ownersOf(events);
  return {
    what: "friction notes",
    isFiltered: (e) => e.type === FRICTION_NOTED,
    filter: ({ value }) =>
      isObject(value) && typeof value["note"] === "string"
        ? { ...value, note: removePrivateDetail(value["note"], projects) }
        : value,
    pullRequestOf: (e) => {
      const owner = owners.get(e.id) ?? null;
      const change = owner === null ? undefined : changes.get(owner);
      return change === undefined ? null : (byChange.get(change) ?? null);
    },
  };
}

/** The factory's log: every event passes the retro's filter, and names its task's pull request (ADR 0016). */
function factoryPublishing(
  events: readonly ExportEvent[],
  projects: readonly string[],
  catalogue: FactoryCatalogue,
): Publishing {
  // Each task's one pull request; null when its events name more than one, which cannot be told apart.
  const byTask = new Map<string, number | null>();
  for (const { change, type, value } of events) {
    const number = catalogue.pullRequestOf(type, value);
    if (change === null || number === null) continue;
    const known = byTask.get(change);
    byTask.set(change, known === undefined || known === number ? number : null);
  }
  return {
    what: "events",
    isFiltered: () => true,
    filter: ({ type, value }) => {
      const filtered = filterText(value, catalogue.safeFields(type), projects);
      if (!isObject(filtered)) return filtered;
      const left = catalogue.neverPublished(type);
      return Object.fromEntries(
        Object.entries(filtered).filter(([name]) => !left.includes(name)),
      );
    },
    pullRequestOf: ({ change }) =>
      change === null ? null : (byTask.get(change) ?? null),
  };
}

/**
 * The published data set's lines. The log is read first, so `pullRequests` (the CLI's `gh pr list`) is called
 * only for a log of orc's, and only when it holds an event of Flight Recorder whose data all parse.
 */
export async function exportEvents<F>(
  log: LogReader,
  pullRequests: () => Promise<Result<readonly PullRequest[], F>>,
): Promise<Result<Exported, ExportFailure<F>>> {
  const catalogue = await chooseCatalogue(log);
  const rows = (await log.all(exportSql(catalogue), [PUBLISHED_PROJECT])).map(
    (r) => ExportRow.parse(r),
  );
  if (rows.length === 0) return { ok: false, error: { kind: "empty" } };

  const events: ExportEvent[] = [];
  for (const row of rows) {
    try {
      events.push({ ...row, value: JSON.parse(row.data) });
    } catch {
      return { ok: false, error: { kind: "bad_data", id: row.id } };
    }
  }

  // Every other project's name in the whole log; Flight Recorder's own is published anyway.
  const projects = (await logProjectNames(log)).filter(
    (n) => n !== PUBLISHED_PROJECT,
  );

  if (catalogue.kind === "factory") {
    return {
      ok: true,
      value: publish(events, factoryPublishing(events, projects, catalogue)),
    };
  }
  const listed = await pullRequests();
  if (!listed.ok) {
    return { ok: false, error: { kind: "pull_requests", error: listed.error } };
  }
  return {
    ok: true,
    value: publish(events, orcPublishing(events, projects, listed.value)),
  };
}

function publish(
  events: readonly ExportEvent[],
  { what, isFiltered, filter, pullRequestOf }: Publishing,
): Exported {
  let count = 0;
  let changed = 0;
  let unlinked = 0;
  const lines = events.map((e) => {
    let data = e.value;
    if (isFiltered(e)) {
      data = filter(e);
      count += 1;
      if (JSON.stringify(data) !== JSON.stringify(e.value)) changed += 1;
    }
    const number = pullRequestOf(e);
    if (number === null) unlinked += 1;
    return JSON.stringify(
      sortKeys({
        change: e.change,
        data,
        delivery: e.delivery,
        id: e.id,
        project: PUBLISHED_PROJECT,
        pull_request: number === null ? null : pullRequestUrl(number),
        source: e.source,
        time: e.time,
        type: e.type,
      }),
    );
  });
  return {
    lines,
    events: events.length,
    deliveries: new Set(events.flatMap((e) => e.delivery ?? [])).size,
    filtered: { what, count, changed },
    unlinked,
  };
}
