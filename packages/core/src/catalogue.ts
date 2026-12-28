// The catalogues (ADR 0013): what the event types of each factory's log mean. orc's reads orc's history and the
// factory's reads the log of the factory that builds Flight Recorder now; the log chooses between them, once per
// command. A catalogue only says what an event is: the counts are made in `delivery-events.ts`, which asks it.

import type { LogEvent } from "./delivery-events.ts";
import { factoryCatalogue } from "./factory-catalogue.ts";
import type { LogReader } from "./log.ts";
import { orcCatalogue } from "./orc-catalogue.ts";

/** What the tools say to the model that depends on whose log they read. */
export interface ToolWording {
  /** The fields of an event, as `describe_log` explains them. */
  readonly fields: readonly {
    readonly name: string;
    readonly meaning: string;
  }[];
  /** The key under which `describe_log` and `list_deliveries` give the events' `source` values. */
  readonly sourcesKey: "versions" | "sources";
  /** The longest delivery a tool takes, and what each tool's `delivery` input means. */
  readonly delivery: {
    readonly maxLength: number;
    readonly read: string;
    readonly facts: string;
  };
  /** What the `source` input of `list_deliveries` and of `find_events` means. */
  readonly source: { readonly deliveries: string; readonly events: string };
  /** The tools' descriptions, before their caps. */
  readonly describeLog: string;
  readonly listDeliveries: string;
  readonly deliveryFacts: string;
  /** What `delivery_facts` still covers when it leaves deliveries out. */
  readonly factsNeverCut: string;
}

/** What a retro and its proposal read and say that depends on whose log they read. */
export interface RetroTerms {
  /** The SQL condition that the event `alias` is the Owner accepting its delivery. */
  readonly accepted: (alias: string) => string;
  /**
   * The SQL condition that the event `alias` settles whether its delivery is accepted: a delivery is covered when its
   * latest such event is an acceptance.
   */
  readonly settles: (alias: string) => string;
  /** The type of a friction note, and the field of its data that holds the note's text. */
  readonly noteType: string;
  readonly noteField: string;
  /** What the retro calls the deliveries it covers, and their acceptance. */
  readonly words: {
    readonly one: string;
    readonly many: string;
    readonly accepted: string;
    /** What causes need, said before how many there are. */
    readonly needs: string;
  };
}

interface CommonCatalogue {
  /**
   * What a query reads after `FROM`: the log's events as this catalogue sees them, with the log's own columns, so
   * every tool and the citation check leave out the same events and name a delivery the same way.
   */
  readonly events: string;
  readonly wording: ToolWording;
  readonly retro: RetroTerms;
  /** The repository of the factory that wrote the log, where a confirmed proposal is opened as an issue. */
  readonly repository: string;
  /** One build attempt; no other event is recorded for it. */
  readonly isBuildAttempt: (e: LogEvent) => boolean;
  /** What an event did to the build attempt before it; null when it neither set it back, stopped it nor decided it. */
  readonly whatHappened: (e: LogEvent) => string | null;
  /** The change an event belongs to, among those of its delivery: an attempt ends where that change's next begins. */
  readonly changeOf: (e: LogEvent) => string | null;
}

/** orc's catalogue: deprecated, kept only to read orc's history, and given nothing new. */
export interface OrcCatalogue extends CommonCatalogue {
  readonly kind: "orc";
  readonly isReview: (e: LogEvent, kind: "spec" | "code") => boolean;
  /** A code review, never the spec's. */
  readonly isSentBackReview: (e: LogEvent) => boolean;
  readonly isPassedReview: (e: LogEvent) => boolean;
  readonly isEscalation: (e: LogEvent) => boolean;
  /** The type of an escalation, for a `find_events` call that pages through them. */
  readonly escalationType: string;
  readonly isCommand: (e: LogEvent) => boolean;
  readonly isTimeout: (e: LogEvent) => boolean;
  readonly isDecision: (e: LogEvent) => boolean;
  readonly isVerdict: (e: LogEvent) => boolean;
  /** An answer of the owner's: a decision other than `merged`, or a judged verdict. */
  readonly isAnswer: (e: LogEvent) => boolean;
  /** An answer's decision or verdict, as the log holds it. */
  readonly answerText: (e: LogEvent) => string;
}

/** Who took a decision, or who has to decide a stop. */
export type Decider = "owner" | "chief";

export interface FactoryCatalogue extends CommonCatalogue {
  readonly kind: "factory";
  /**
   * The fields of a type's data whose text is safe, since the factory fixes its values or its form: a retro and the
   * export filter the text of every other field (ADR 0015, ADR 0016).
   */
  readonly safeFields: (type: string) => readonly string[];
  /** The fields of a type's data that the export leaves out (ADR 0016). */
  readonly neverPublished: (type: string) => readonly string[];
  /** The number of the pull request that an event of `type` names for its task; null when it names none. */
  readonly pullRequestOf: (type: string, data: unknown) => number | null;
  readonly isReview: (e: LogEvent) => boolean;
  readonly isSentBackReview: (e: LogEvent) => boolean;
  readonly isPassedReview: (e: LogEvent) => boolean;
  readonly isStop: (e: LogEvent) => boolean;
  /** A stop that waits for the Owner to decide it. */
  readonly isOwnersStop: (e: LogEvent) => boolean;
  readonly isDecisionBy: (e: LogEvent, by: Decider) => boolean;
  /** A decision that lets a stop through. */
  readonly isAllowed: (e: LogEvent) => boolean;
}

export type Catalogue = OrcCatalogue | FactoryCatalogue;

/** The catalogue a retro or a proposal was made with, by the `catalogue` it holds: none when it is orc's. */
export const catalogueOf = (made: {
  readonly catalogue?: "factory" | undefined;
}): Catalogue =>
  made.catalogue === "factory" ? factoryCatalogue : orcCatalogue;

/** A row when the log holds any event of the factory's, whether or not its catalogue still counts the type. */
const FACTORY_EVENT_SQL =
  "SELECT 1 AS found FROM events WHERE type GLOB 'factory.*' LIMIT 1";

/** The catalogue `log` is read with: the factory's when it holds any event of the factory's, else orc's. */
export async function chooseCatalogue(log: LogReader): Promise<Catalogue> {
  const found = await log.all(FACTORY_EVENT_SQL, []);
  return found.length > 0 ? factoryCatalogue : orcCatalogue;
}
