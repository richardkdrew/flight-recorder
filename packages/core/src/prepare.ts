// The prepared answers (ADR 0010): the site's suggested questions answered by `ask()` and one `retro()`, over a
// published data set loaded as the log, with every cited id turned into a link on the site's timeline. The CLI
// reads the data set and writes the file; the core runs the agent and builds the file's object.

import * as z from "zod";

import {
  askWith,
  MODEL,
  type AskFailure,
  type AskOutcome,
  type AskRecord,
} from "./ask.ts";
import { chooseCatalogue, type Catalogue } from "./catalogue.ts";
import type { LimitOverrides } from "./limits.ts";
import type { LogReader } from "./log.ts";
import type { ModelRunner } from "./model.ts";
import { promptFor, sha256 } from "./prompt.ts";
import type { Result } from "./result.ts";
import {
  retroWith,
  type RetroCause,
  type RetroFacts,
  type RetroFailure,
  type RetroItem,
  type RetroOutcome,
  type RetroRecord,
} from "./retro.ts";

/** The questions the site suggests, in the order it shows them (Q1 of docs/specs/prepared-answers.md). */
export const SUGGESTED_QUESTIONS = [
  "Which change took the most build attempts, and what stopped it?",
  "Which change waited longest on the owner, and at which step?",
  "How often did code review send a change back, and which changes?",
  "What did the factory escalate for, and how did the owner answer?",
  "Which friction notes repeat across changes?",
] as const;

/** The prepared file's format; the site reads it, so a change to the file's shape changes this. */
export const PREPARED_FORMAT = 1;

export interface PrepareDeps {
  readonly log: LogReader;
  readonly model: ModelRunner;
  /** The text of prompts/ask.md, for a data set of orc's events. */
  readonly askPrompt: string;
  /** The text of prompts/ask-factory.md, for one of the factory's; a runtime that only reads orc's may leave it out. */
  readonly askFactoryPrompt?: string | undefined;
  /** The text of prompts/retro.md, for a data set of orc's events. */
  readonly retroPrompt: string;
  /** The text of prompts/retro-factory.md, for one of the factory's; it may be left out as `askFactoryPrompt` may. */
  readonly retroFactoryPrompt?: string | undefined;
  readonly clock: () => number;
  readonly signal?: AbortSignal | undefined;
  readonly limits?: LimitOverrides | undefined;
}

/** The data set the answers come from, as the CLI read it. */
export interface PreparedDataSet {
  /** Its events, one to a line. */
  readonly events: number;
  /** SHA-256 of its bytes, in lowercase hex. */
  readonly sha256: string;
}

/** A cited id and its anchor on the site's timeline. */
export interface Citation {
  readonly id: string;
  /** `/timeline/#<event id>`: the id itself, or a delivery's earliest event. */
  readonly href: string;
}

export type PreparedAnswer =
  | {
      readonly kind: "answer";
      readonly question: string;
      readonly text: string;
      readonly cites: readonly Citation[];
    }
  | {
      readonly kind: "not_enough_data";
      readonly question: string;
      readonly needs: string;
    };

type Linked<T extends { readonly cites: readonly string[] }> = Omit<
  T,
  "cites"
> & { readonly cites: readonly Citation[] };

/** The retro's facts as the file holds them, of the same keys whichever catalogue its sections come from. */
type PreparedFacts = Pick<
  RetroFacts,
  "since" | "leftOut" | "changes" | "otherNotes"
>;

/** `retro()`'s outcome without its record and its catalogue, each citation linked. */
export type PreparedRetro = PreparedFacts &
  (
    | {
        readonly kind: "retro";
        readonly causes: readonly Linked<RetroCause>[];
        readonly wentWell: readonly Linked<RetroItem>[];
      }
    | { readonly kind: "not_enough_data"; readonly needs: string }
  );

/** The prepared file's object. */
export interface Prepared {
  readonly format: typeof PREPARED_FORMAT;
  readonly dataSet: PreparedDataSet;
  readonly model: string;
  readonly prompts: { readonly ask: string; readonly retro: string };
  readonly answers: readonly PreparedAnswer[];
  readonly retro: PreparedRetro;
}

/** What each model step did, in order, for the CLI's stderr lines. */
export type PrepareRecords = readonly (AskRecord | RetroRecord)[];

export type PrepareFailure =
  | {
      readonly kind: "question";
      readonly question: string;
      readonly failure: AskFailure;
      /** The steps before this question. */
      readonly records: PrepareRecords;
    }
  | {
      readonly kind: "retro";
      readonly failure: RetroFailure;
      /** The questions' steps. */
      readonly records: PrepareRecords;
    };

export type PrepareResult = Result<
  { readonly prepared: Prepared; readonly records: PrepareRecords },
  PrepareFailure
>;

/**
 * Each id in ?1 with the event its link points at: the event of that id, or else the earliest event of the
 * delivery the catalogue calls that, by time and then `seq`; null for neither.
 */
const anchorsSql = ({ events }: Catalogue): string => `
SELECT c.value AS id,
       COALESCE(
         (SELECT e.id FROM ${events} AS e WHERE e.id = c.value),
         (SELECT e.id FROM ${events} AS e
           WHERE e.delivery = c.value
           ORDER BY julianday(e.time), e.seq
           LIMIT 1)) AS event
  FROM json_each(?1) AS c`;

const AnchorRow = z.object({ id: z.string(), event: z.string().nullable() });

/**
 * The failures a question is tried once more for (AC54, as the owner corrected it): an answer withheld by the citation
 * check, or a reply not in the expected form. A model's next reply may pass; the cap, the timeout, a failed call
 * and Ctrl-C would only fail again or are the owner's.
 */
const RETRIED_FAILURES: ReadonlySet<string> = new Set([
  "withheld",
  "bad_reply",
]);

/**
 * Runs `step` and, when it fails in a way `RETRIED_FAILURES` names, runs it once more, unchanged; the failed
 * attempt's record goes into `records`, since its calls were made. The retry's result is the step's result.
 */
async function withOneRetry<T, F extends { readonly kind: string }>(
  step: () => Promise<Result<T, F>>,
  recordOf: (failure: F) => AskRecord | RetroRecord | null,
  records: (AskRecord | RetroRecord)[],
): Promise<Result<T, F>> {
  const first = await step();
  if (first.ok || !RETRIED_FAILURES.has(first.error.kind)) return first;
  const record = recordOf(first.error);
  if (record) records.push(record);
  return step();
}

/**
 * Answers every suggested question in turn, then runs the retro, stopping at the first failure; a step that is
 * withheld or whose reply is not in the expected form is tried once more first. The data set chooses the catalogue it is
 * read with, and so the prompts (ADR 0016).
 */
export async function prepareAnswers(
  deps: PrepareDeps,
  dataSet: PreparedDataSet,
): Promise<PrepareResult> {
  const catalogue = await chooseCatalogue(deps.log);
  // Both before the first request, so a caller that left the factory's out spends nothing.
  const askPrompt = promptFor(
    catalogue,
    deps.askPrompt,
    deps.askFactoryPrompt,
    "askFactoryPrompt",
  );
  const retroPrompt = promptFor(
    catalogue,
    deps.retroPrompt,
    deps.retroFactoryPrompt,
    "retroFactoryPrompt",
  );
  const records: (AskRecord | RetroRecord)[] = [];
  const outcomes: { question: string; outcome: AskOutcome }[] = [];
  for (const question of SUGGESTED_QUESTIONS) {
    const result = await withOneRetry(
      () =>
        askWith(catalogue, question, {
          log: deps.log,
          model: deps.model,
          prompt: deps.askPrompt,
          factoryPrompt: deps.askFactoryPrompt,
          clock: deps.clock,
          signal: deps.signal,
          limits: deps.limits,
        }),
      (failure) => failure.record,
      records,
    );
    if (!result.ok) {
      return {
        ok: false,
        error: {
          kind: "question",
          question,
          failure: result.error,
          records: [...records],
        },
      };
    }
    records.push(result.value.record);
    outcomes.push({ question, outcome: result.value });
  }

  // `retroWith()` asks once more itself (ADR 0011), as for `flight retro` and `flight propose`, so the retro is
  // not wrapped in `withOneRetry()` here and is never tried more than twice (AC81); a failed first attempt's
  // record goes before the retry's.
  const retroRun = await retroWith(catalogue, {
    log: deps.log,
    model: deps.model,
    prompt: deps.retroPrompt,
    factoryPrompt: deps.retroFactoryPrompt,
    clock: deps.clock,
    signal: deps.signal,
    limits: deps.limits,
  });
  if (retroRun.firstAttempt) records.push(retroRun.firstAttempt);
  const retroResult = retroRun.result;
  if (!retroResult.ok) {
    return {
      ok: false,
      error: {
        kind: "retro",
        failure: retroResult.error,
        records: [...records],
      },
    };
  }
  const retroOutcome = retroResult.value;
  if (retroOutcome.record) records.push(retroOutcome.record);

  const cited = [
    ...outcomes.flatMap(({ outcome }) =>
      outcome.kind === "answer" ? outcome.cites : [],
    ),
    ...(retroOutcome.kind === "retro"
      ? [...retroOutcome.causes, ...retroOutcome.wentWell].flatMap(
          (item) => item.cites,
        )
      : []),
  ];
  const link = await linker(deps.log, catalogue, cited);

  const prepared: Prepared = {
    format: PREPARED_FORMAT,
    dataSet: { events: dataSet.events, sha256: dataSet.sha256 },
    model: MODEL,
    prompts: {
      ask: await sha256(askPrompt),
      retro: await sha256(retroPrompt),
    },
    answers: outcomes.map(({ question, outcome }): PreparedAnswer =>
      outcome.kind === "answer"
        ? {
            kind: "answer",
            question,
            text: outcome.text,
            cites: outcome.cites.map(link),
          }
        : { kind: "not_enough_data", question, needs: outcome.needs },
    ),
    retro: preparedRetro(retroOutcome, link),
  };
  return { ok: true, value: { prepared, records } };
}

/** Looks up every cited id's anchor with one query, and gives a function from an id to its citation. */
async function linker(
  log: LogReader,
  catalogue: Catalogue,
  ids: readonly string[],
): Promise<(id: string) => Citation> {
  const unique = [...new Set(ids)];
  const rows =
    unique.length === 0
      ? []
      : await log.all(anchorsSql(catalogue), [JSON.stringify(unique)]);
  const anchors = new Map<string, string>();
  for (const row of rows) {
    const { id, event } = AnchorRow.parse(row);
    if (event !== null) anchors.set(id, event);
  }
  return (id) => {
    const event = anchors.get(id);
    // The citation checks accept only ids the log returned, so every one has an event.
    if (event === undefined) {
      throw new Error(`the cited id ${id} is no event or delivery of the log`);
    }
    return { id, href: `/timeline/#${event}` };
  };
}

/** The retro's outcome as the file holds it: without its record and its catalogue, every citation linked. */
function preparedRetro(
  outcome: RetroOutcome,
  link: (id: string) => Citation,
): PreparedRetro {
  const facts: PreparedFacts = {
    since: outcome.since,
    leftOut: outcome.leftOut,
    changes: outcome.changes,
    otherNotes: outcome.otherNotes,
  };
  if (outcome.kind === "not_enough_data") {
    return { ...facts, kind: "not_enough_data", needs: outcome.needs };
  }
  return {
    ...facts,
    kind: "retro",
    causes: outcome.causes.map((cause) => ({
      ...cause,
      cites: cause.cites.map(link),
    })),
    wentWell: outcome.wentWell.map((item) => ({
      ...item,
      cites: item.cites.map(link),
    })),
  };
}
