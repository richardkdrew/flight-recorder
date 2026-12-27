// The agent's five tools, over the log as its catalogue reads it (ADR 0013). Each only reads, takes Zod-parsed input,
// runs fixed parameterised queries, and returns at most BYTE_CAP bytes of JSON, and at most ROW_CAP events or
// deliveries; `delivery_facts` has a byte cap of its own and no row cap. Every event id and delivery id a tool returns
// is added to `returned`, which the citation check reads.

import * as z from "zod";

import type {
  Catalogue,
  FactoryCatalogue,
  OrcCatalogue,
  ToolWording,
} from "./catalogue.ts";
import {
  byDelivery,
  LOG_EVENT_COLUMNS,
  tasksOf,
  type LogEvent,
} from "./delivery-events.ts";
import {
  deliveryFacts,
  idsIn,
  keepEscalationIds,
  summarise,
  type FactsSummary,
} from "./delivery-facts.ts";
import {
  factoryDeliveryFacts,
  factoryIdsIn,
  summariseFactory,
} from "./factory-facts.ts";
import { BYTE_CAP, DELIVERY_FACTS_BYTE_CAP, ROW_CAP } from "./limits.ts";
import { projectMatches, projectName, type LogReader } from "./log.ts";
import { tool, type RunnableTool } from "./model.ts";

/** An event as the tools return it: `data` parsed, `project` reduced to its last path segment. */
export interface ToolEvent {
  readonly id: string;
  readonly time: string;
  readonly type: string;
  readonly project: string | null;
  readonly change: string | null;
  readonly delivery: string | null;
  readonly source: string;
  readonly data: unknown;
}

const EventRow = z.object({
  id: z.string(),
  time: z.string(),
  type: z.string(),
  project: z.string().nullable(),
  change: z.string().nullable(),
  delivery: z.string().nullable(),
  source: z.string(),
  data: z.string(),
});

const EVENT_COLUMNS = "id, time, type, project, change, delivery, source, data";

const encoder = new TextEncoder();
const bytes = (text: string): number => encoder.encode(text).length;

interface Fitted<T> {
  readonly rows: readonly T[];
  readonly truncated: boolean;
  readonly text: string;
}

/**
 * Keeps the first rows that fit both caps, dropping from the end; `more` says the query had rows past these.
 * `envelope` builds the whole result from the rows kept and the final `truncated`, and the cap is checked
 * against that exact JSON. The result can only exceed `byteCap` if the envelope with no rows does on its own.
 */
export function fitRows<T>(
  rows: readonly T[],
  more: boolean,
  envelope: (rows: readonly T[], truncated: boolean) => unknown,
  rowCap: number = ROW_CAP,
  byteCap: number = BYTE_CAP,
): Fitted<T> {
  const candidates = rows.slice(0, rowCap);
  const cut = more || rows.length > candidates.length;
  const render = (kept: number): Fitted<T> => {
    const fitted = candidates.slice(0, kept);
    const truncated = cut || kept < candidates.length;
    return {
      rows: fitted,
      truncated,
      text: JSON.stringify(envelope(fitted, truncated)),
    };
  };
  const fits = (result: Fitted<T>): boolean => bytes(result.text) <= byteCap;
  const all = render(candidates.length);
  if (fits(all)) return all;
  // The size never shrinks as rows are added: a row adds at least 2 bytes, and `false` is only 1 byte
  // longer than `true`, so the largest number of rows that fits is found by halving.
  let lo = 0;
  let hi = candidates.length;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(render(mid))) lo = mid;
    else hi = mid;
  }
  return render(lo);
}

function parseData(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function toEvent(row: unknown): ToolEvent {
  const e = EventRow.parse(row);
  return { ...e, project: projectName(e.project), data: parseData(e.data) };
}

const Name = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[^/]+$/, "a project's folder name, with no /");
const Source = z.string().min(1).max(200);
const Limit = z
  .number()
  .int()
  .min(1)
  .max(ROW_CAP)
  .optional()
  .describe(`At most this many rows, up to ${String(ROW_CAP)}, the default.`);
const Time = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);

const DescribeInput = z.strictObject({});

/** The tools' inputs, a delivery being an id on orc's log and a name on the factory's. */
function toolInputs({ delivery, source }: ToolWording) {
  const Delivery = z.string().min(1).max(delivery.maxLength);
  return {
    ListDeliveries: z.strictObject({
      source: Source.optional().describe(source.deliveries),
      project: Name.optional().describe(
        "Only this project, by its folder name.",
      ),
      limit: Limit,
    }),
    ReadDelivery: z.strictObject({
      delivery: Delivery.describe(delivery.read),
    }),
    DeliveryFacts: z.strictObject({
      delivery: Delivery.optional().describe(delivery.facts),
      project: Name.optional().describe(
        "Only this project, by its folder name.",
      ),
    }),
    FindEvents: z.strictObject({
      type: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe("Only events of this type."),
      source: Source.optional().describe(source.events),
      project: Name.optional().describe(
        "Only this project, by its folder name.",
      ),
      delivery: Delivery.optional().describe("Only events of this delivery."),
      since: Time.optional().describe(
        "Only events at or after this date or time.",
      ),
      until: Time.optional().describe("Only events before this date or time."),
      limit: Limit,
    }),
  };
}

type ToolInputs = {
  readonly [K in keyof ReturnType<typeof toolInputs>]: z.infer<
    ReturnType<typeof toolInputs>[K]
  >;
};

const Count = z.number().int();
const OverviewRow = z.object({
  events: Count,
  deliveries: Count,
  first: z.string().nullable(),
  last: z.string().nullable(),
});
const TypeRow = z.object({ type: z.string(), events: Count });
const FieldRow = z.object({
  type: z.string(),
  field: z.union([z.string(), z.number()]),
});
const VersionRow = z.object({
  source: z.string(),
  events: Count,
  first: z.string(),
  last: z.string(),
});
const DeliveryRow = z.object({
  id: z.string(),
  project: z.string().nullable(),
  change: z.string().nullable(),
  first: z.string(),
  last: z.string(),
  sources: z.string(),
  changes: z.string(),
});
const Changes = z.array(z.string().nullable());
const CountRow = z.object({
  delivery: z.string(),
  type: z.string(),
  events: Count,
});

async function describeLog(
  log: LogReader,
  catalogue: Catalogue,
): Promise<string> {
  const [overview, types, fields, versions] = await Promise.all([
    log.all(
      `SELECT COUNT(*) AS events, COUNT(DISTINCT delivery) AS deliveries, MIN(time) AS first, MAX(time) AS last FROM ${catalogue.events}`,
      [],
    ),
    log.all(
      `SELECT type, COUNT(*) AS events FROM ${catalogue.events} GROUP BY type ORDER BY type`,
      [],
    ),
    log.all(
      `SELECT DISTINCT e.type AS type, j.key AS field FROM ${catalogue.events} AS e, json_each(e.data) AS j WHERE json_valid(e.data) ORDER BY type, field`,
      [],
    ),
    log.all(
      `SELECT source, COUNT(*) AS events, MIN(time) AS first, MAX(time) AS last FROM ${catalogue.events} GROUP BY source ORDER BY first DESC, source`,
      [],
    ),
  ]);
  const totals = OverviewRow.parse(overview[0]);
  const fieldsByType = new Map<string, string[]>();
  for (const row of fields) {
    const { type, field } = FieldRow.parse(row);
    fieldsByType.set(type, [...(fieldsByType.get(type) ?? []), String(field)]);
  }
  const typeList = types.map((row) => {
    const { type, events } = TypeRow.parse(row);
    return { type, events, data_fields: fieldsByType.get(type) ?? [] };
  });
  const versionList = versions.map((row) => {
    const v = VersionRow.parse(row);
    return {
      source: v.source,
      events: v.events,
      first_time: v.first,
      last_time: v.last,
    };
  });
  // The types and the versions are one list of rows for the caps, in the order the result holds them, so
  // the byte cap covers the whole result and rows are dropped from the end: the oldest versions first,
  // then the types. (On the factory's log a version is a source.) Neither is a list of events or deliveries, so only the byte cap applies.
  type Row =
    | { readonly type: (typeof typeList)[number] }
    | { readonly version: (typeof versionList)[number] };
  const rows: Row[] = [
    ...typeList.map((type) => ({ type })),
    ...versionList.map((version) => ({ version })),
  ];
  const fitted = fitRows(
    rows,
    false,
    (kept, truncated) => ({
      fields: catalogue.wording.fields,
      events: totals.events,
      deliveries: totals.deliveries,
      first_time: totals.first,
      last_time: totals.last,
      types: kept.flatMap((row) => ("type" in row ? [row.type] : [])),
      [catalogue.wording.sourcesKey]: kept.flatMap((row) =>
        "version" in row ? [row.version] : [],
      ),
      truncated,
    }),
    Infinity,
  );
  return fitted.text;
}

async function listDeliveries(
  log: LogReader,
  catalogue: Catalogue,
  input: ToolInputs["ListDeliveries"],
  returned: Set<string>,
): Promise<string> {
  const limit = input.limit ?? ROW_CAP;
  const rows = await log.all(
    `SELECT delivery AS id, MAX(project) AS project, MAX(change) AS change, MIN(time) AS first, MAX(time) AS last,
            json_group_array(DISTINCT source) AS sources, json_group_array(DISTINCT change) AS changes
       FROM ${catalogue.events}
      WHERE delivery IS NOT NULL AND ${projectMatches(2)}
      GROUP BY delivery
     HAVING ?1 IS NULL OR SUM(source = ?1) > 0
      ORDER BY first, id
      LIMIT ?3`,
    [input.source ?? null, input.project ?? null, limit + 1],
  );
  const deliveries = rows.slice(0, limit).map((row) => DeliveryRow.parse(row));
  const counts = await log.all(
    `SELECT delivery, type, COUNT(*) AS events FROM ${catalogue.events}
      WHERE delivery IN (SELECT value FROM json_each(?1))
      GROUP BY delivery, type ORDER BY delivery, type`,
    [JSON.stringify(deliveries.map((d) => d.id))],
  );
  const byDelivery = new Map<string, Record<string, number>>();
  for (const row of counts) {
    const c = CountRow.parse(row);
    byDelivery.set(c.delivery, {
      ...byDelivery.get(c.delivery),
      [c.type]: c.events,
    });
  }
  const shaped = deliveries.map((d) => ({
    id: d.id,
    project: projectName(d.project),
    ...(catalogue.kind === "orc"
      ? { change: d.change }
      : { tasks: tasksOf(Changes.parse(JSON.parse(d.changes))) }),
    first_time: d.first,
    last_time: d.last,
    [catalogue.wording.sourcesKey]: z
      .array(z.string())
      .parse(JSON.parse(d.sources))
      .sort(),
    events: byDelivery.get(d.id) ?? {},
  }));
  const fitted = fitRows(
    shaped,
    rows.length > limit,
    (deliveries, truncated) => ({
      deliveries,
      truncated,
    }),
  );
  for (const d of fitted.rows) returned.add(d.id);
  return fitted.text;
}

function events(
  rows: readonly Record<string, unknown>[],
  limit: number,
  returned: Set<string>,
  envelope: (events: readonly ToolEvent[], truncated: boolean) => unknown,
): string {
  const fitted = fitRows(
    rows.slice(0, limit).map(toEvent),
    rows.length > limit,
    envelope,
  );
  for (const e of fitted.rows) {
    returned.add(e.id);
    if (e.delivery !== null) returned.add(e.delivery);
  }
  return fitted.text;
}

async function readDelivery(
  log: LogReader,
  catalogue: Catalogue,
  input: ToolInputs["ReadDelivery"],
  returned: Set<string>,
): Promise<string> {
  const rows = await log.all(
    `SELECT ${EVENT_COLUMNS} FROM ${catalogue.events} WHERE delivery = ?1 ORDER BY time, seq LIMIT ?2`,
    [input.delivery, ROW_CAP + 1],
  );
  return events(rows, ROW_CAP, returned, (events, truncated) => ({
    delivery: input.delivery,
    events,
    truncated,
  }));
}

async function findEvents(
  log: LogReader,
  catalogue: Catalogue,
  input: ToolInputs["FindEvents"],
  returned: Set<string>,
): Promise<string> {
  const limit = input.limit ?? ROW_CAP;
  const rows = await log.all(
    `SELECT ${EVENT_COLUMNS} FROM ${catalogue.events}
      WHERE (?1 IS NULL OR type = ?1)
        AND (?2 IS NULL OR source = ?2)
        AND ${projectMatches(3)}
        AND (?4 IS NULL OR delivery = ?4)
        AND (?5 IS NULL OR julianday(time) >= julianday(?5))
        AND (?6 IS NULL OR julianday(time) < julianday(?6))
      ORDER BY time, seq
      LIMIT ?7`,
    [
      input.type ?? null,
      input.source ?? null,
      input.project ?? null,
      input.delivery ?? null,
      input.since ?? null,
      input.until ?? null,
      limit + 1,
    ],
  );
  return events(rows, limit, returned, (events, truncated) => ({
    events,
    truncated,
  }));
}

/** Every event of the deliveries asked for, in the log's order, so a delivery's first event gives its place. */
const factsEventsSql = ({ events }: Catalogue): string => `
SELECT ${LOG_EVENT_COLUMNS} FROM ${events}
 WHERE delivery IS NOT NULL
   AND (?1 IS NULL OR delivery = ?1)
   AND (?2 IS NULL OR delivery IN (SELECT delivery FROM ${events} WHERE ${projectMatches(2)}))
   AND julianday(time) IS NOT NULL
 ORDER BY julianday(time), seq`;

/** The summary as `delivery_facts` returns it, which can leave out some escalation ids. */
type ShownSummary = FactsSummary & {
  readonly escalation_ids_left_out?: {
    readonly count: number;
    readonly find_events: Readonly<ToolInputs["FindEvents"]>;
  };
};

/** A time `find_events` takes as `since`, at or before `e`'s, so a call with it returns `e`. */
function sinceOf(e: LogEvent): string {
  if (Time.safeParse(e.time).success) return e.time;
  // A time the log holds in another form: a millisecond earlier, since `ms` is rounded.
  return new Date(e.ms - 1).toISOString();
}

/**
 * The summary as a result can hold it. Only `escalation_kinds`' ids are ever cut: when the summary alone would pass
 * the cap, it keeps the oldest escalations' ids that fit, in the log's order, and `escalation_ids_left_out` says how
 * many are not there and the `find_events` call that pages through them, oldest first, from the first one left out.
 * `find_events` adds each id it returns to `returned`, so every escalation's id can still be cited.
 */
function summaryThatFits(
  summary: FactsSummary,
  logEvents: readonly LogEvent[],
  catalogue: OrcCatalogue,
  input: ToolInputs["DeliveryFacts"],
  fits: (summary: object) => boolean,
): ShownSummary {
  if (fits(summary)) return summary;
  const ids = new Set(summary.escalation_kinds.flatMap((k) => k.ids));
  const escalations = logEvents.filter((e) => ids.has(e.id));
  const keeping = (kept: number): ShownSummary => {
    const first = escalations[kept];
    if (!first) return summary;
    return {
      ...keepEscalationIds(
        summary,
        new Set(escalations.slice(0, kept).map((e) => e.id)),
      ),
      escalation_ids_left_out: {
        count: escalations.length - kept,
        find_events: {
          type: catalogue.escalationType,
          ...(input.project === undefined ? {} : { project: input.project }),
          ...(input.delivery === undefined ? {} : { delivery: input.delivery }),
          since: sinceOf(first),
        },
      },
    };
  };
  // Each id kept adds more bytes than the counts it shortens take away, so the most that fit are found by halving.
  // With none kept the summary may still not fit (`most_build_attempts` is never cut), and then it is that.
  let lo = 0;
  let hi = escalations.length;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(keeping(mid))) lo = mid;
    else hi = mid;
  }
  return keeping(lo);
}

/** A result of `delivery_facts`, and the ids it holds. */
interface FactsResult {
  readonly text: string;
  readonly ids: readonly string[];
}

/** The whole result: the summary, then the entries of as many deliveries as were kept of `all`. */
const factsEnvelope = (
  summary: object,
  deliveries: readonly object[],
  all: number,
  truncated: boolean,
): object => ({
  ...summary,
  deliveries,
  left_out: all - deliveries.length,
  truncated,
});

/** `entries` with their summary, dropping the last entries that do not fit the tool's cap. */
const fitFacts = <T extends object>(
  summary: object,
  entries: readonly T[],
): Fitted<T> =>
  fitRows(
    entries,
    false,
    (kept, truncated) =>
      factsEnvelope(summary, kept, entries.length, truncated),
    Infinity,
    DELIVERY_FACTS_BYTE_CAP,
  );

function orcFacts(
  grouped: ReadonlyMap<string, readonly LogEvent[]>,
  catalogue: OrcCatalogue,
  input: ToolInputs["DeliveryFacts"],
): FactsResult {
  const facts = [...grouped].map(([id, events]) =>
    deliveryFacts(id, events, catalogue),
  );
  // The order isAfter() gives, across every delivery.
  const logEvents = [...grouped.values()]
    .flat()
    .sort((a, b) => a.ms - b.ms || a.seq - b.seq);
  const summary = summaryThatFits(
    summarise(
      facts,
      logEvents.map((e) => e.id),
    ),
    logEvents,
    catalogue,
    input,
    // With no entry, and `false`, which is longer than `true`.
    (s) =>
      bytes(JSON.stringify(factsEnvelope(s, [], facts.length, false))) <=
      DELIVERY_FACTS_BYTE_CAP,
  );
  const { rows, text } = fitFacts(summary, facts);
  return { text, ids: idsIn(summary, rows) };
}

function factoryFacts(
  grouped: ReadonlyMap<string, readonly LogEvent[]>,
  catalogue: FactoryCatalogue,
): FactsResult {
  const facts = [...grouped].map(([name, events]) =>
    factoryDeliveryFacts(name, events, catalogue),
  );
  const summary = summariseFactory(facts);
  const { rows, text } = fitFacts(summary, facts);
  return { text, ids: factoryIdsIn(summary, rows) };
}

async function factsOfDeliveries(
  log: LogReader,
  catalogue: Catalogue,
  input: ToolInputs["DeliveryFacts"],
  returned: Set<string>,
): Promise<string> {
  const rows = await log.all(factsEventsSql(catalogue), [
    input.delivery ?? null,
    input.project ?? null,
  ]);
  const grouped = byDelivery(rows);
  const { text, ids } =
    catalogue.kind === "orc"
      ? orcFacts(grouped, catalogue, input)
      : factoryFacts(grouped, catalogue);
  for (const id of ids) returned.add(id);
  return text;
}

const CAPS = `At most ${String(ROW_CAP)} rows and ${String(BYTE_CAP)} bytes; "truncated": true means there were more, so narrow the query.`;

/** The tools for one question, reading `log` through `catalogue` and adding every id they return to `returned`. */
export function makeTools(
  log: LogReader,
  catalogue: Catalogue,
  returned: Set<string>,
): RunnableTool[] {
  const { wording } = catalogue;
  const inputs = toolInputs(wording);
  return [
    tool({
      name: "describe_log",
      description: `${wording.describeLog} At most ${String(BYTE_CAP)} bytes; "truncated": true means some types or ${wording.sourcesKey} were left out.`,
      schema: DescribeInput,
      run: () => describeLog(log, catalogue),
    }),
    tool({
      name: "list_deliveries",
      description: `${wording.listDeliveries} ${CAPS}`,
      schema: inputs.ListDeliveries,
      run: (input) => listDeliveries(log, catalogue, input, returned),
    }),
    tool({
      name: "read_delivery",
      description: `Returns one delivery's events, oldest first. ${CAPS}`,
      schema: inputs.ReadDelivery,
      run: (input) => readDelivery(log, catalogue, input, returned),
    }),
    tool({
      name: "find_events",
      description: `Finds events matching every filter given, oldest first. It gives no total count, only whether there are more. ${CAPS}`,
      schema: inputs.FindEvents,
      run: (input) => findEvents(log, catalogue, input, returned),
    }),
    tool({
      name: "delivery_facts",
      description: `${wording.deliveryFacts} At most ${String(DELIVERY_FACTS_BYTE_CAP)} bytes; "truncated": true means the last "left_out" deliveries have no entry here, though ${wording.factsNeverCut} still cover them: ask for one by its "delivery".`,
      schema: inputs.DeliveryFacts,
      run: (input) => factsOfDeliveries(log, catalogue, input, returned),
    }),
  ];
}
