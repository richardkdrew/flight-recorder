// The factory's catalogue (ADR 0013): the event types docs/events.md of richardkdrew/agentic-software-factory-v3
// lists as written. A delivery is one project's outcome, `<project>/<outcome>`, and its changes are its tasks.

import * as z from "zod";

import type { Decider, FactoryCatalogue } from "./catalogue.ts";
import { field, type LogEvent } from "./delivery-events.ts";
import { dataFieldSql, PROJECT_NAME_SQL } from "./log.ts";

const AGENT_FINISHED = "factory.agent.finished.v2";
const CHECKS_RECORDED = "factory.checks.recorded.v2";
const REVIEW_RECORDED = "factory.review.recorded.v2";
const TASK_STOPPED = "factory.task.stopped.v1";
const DECISION_MADE = "factory.decision.made.v2";
const STATUS_CHANGED = "factory.outcome.status_changed.v1";
const FRICTION_NOTED = "factory.friction.noted.v1";
const TASK_MERGED = "factory.task.merged.v2";
const TASK_PUSHED = "factory.task.pushed.v2";

/** The factory's repository, where a proposal from its log is opened. */
export const FACTORY_REPO = "richardkdrew/agentic-software-factory-v3";

/**
 * The types the factory writes, each with its safe fields: those that hold text whose values or form the factory
 * fixes, which are ids, hashes and fixed values. A retro and the export filter the text of every field not named here
 * (ADR 0015, ADR 0016), so a field belongs here only when no one can write their own words in it; numbers and true or
 * false hold no text and need no naming. Every other type in the log, whether it is no longer written, orc's or one this list has not learnt,
 * is left out of everything the tools return.
 */
const SAFE_FIELDS_OF: Readonly<Record<string, readonly string[]>> = {
  [AGENT_FINISHED]: ["session", "role", "harness", "brief", "outcome"],
  [CHECKS_RECORDED]: ["session", "commit"],
  "factory.command.finished.v1": ["session", "outcome"],
  [DECISION_MADE]: ["session", "commit", "decision", "by", "role"],
  "factory.eval.finished.v2": ["session", "role", "harness"],
  [FRICTION_NOTED]: ["session", "by"],
  "factory.outcome.created.v1": ["session", "by"],
  [STATUS_CHANGED]: ["session", "status", "by"],
  [REVIEW_RECORDED]: ["session", "commit", "verdict", "harness"],
  "factory.session.started.v1": ["session", "harness", "brief"],
  "factory.task.created.v1": ["session", "by"],
  [TASK_MERGED]: ["session", "commit", "by"],
  [TASK_PUSHED]: ["session", "commit", "role"],
  [TASK_STOPPED]: ["session", "commit", "reason", "kinds", "whose"],
  "factory.tests.frozen.v2": ["session", "commit", "tree", "by"],
};

/**
 * The fields the export leaves out, by type (ADR 0016): a friction note's `issue` is an address in the factory's
 * private repository, which filtered would be a broken link and whole one that no visitor can open.
 */
const NEVER_PUBLISHED_OF: Readonly<Record<string, readonly string[]>> = {
  [FRICTION_NOTED]: ["issue"],
};

const WRITTEN_TYPES: readonly string[] = Object.keys(SAFE_FIELDS_OF);

/** The written events, each `delivery` as `<project>/<outcome>`; an eval's events, and those with no project, have none. */
const EVENTS_SQL = `(
SELECT seq, id, time, type, project, change,
       CASE WHEN substr(project, 1, 5) <> 'eval:' THEN ${PROJECT_NAME_SQL} || '/' || delivery END AS delivery,
       source, data
  FROM events
 WHERE type IN (${WRITTEN_TYPES.map((type) => `'${type}'`).join(", ")}))`;

const PullRequestData = z.object({ pr: z.number().int().positive() });

function pullRequestOf(type: string, data: unknown): number | null {
  if (type !== TASK_PUSHED && type !== TASK_MERGED) return null;
  const parsed = PullRequestData.safeParse(data);
  return parsed.success ? parsed.data.pr : null;
}

const isReview = (e: LogEvent): boolean => e.type === REVIEW_RECORDED;

const isSentBackReview = (e: LogEvent): boolean =>
  isReview(e) && e.data["verdict"] === "changes_requested";

const isPassedReview = (e: LogEvent): boolean =>
  isReview(e) && e.data["verdict"] === "pass";

const isStop = (e: LogEvent): boolean => e.type === TASK_STOPPED;

const isDecision = (e: LogEvent): boolean => e.type === DECISION_MADE;

/** The SQL condition that the event `alias` changes an outcome's status. */
const isStatusSql = (alias: string): string =>
  `${alias}.type = '${STATUS_CHANGED}'`;

function whatHappened(e: LogEvent): string | null {
  if (e.type === CHECKS_RECORDED && e.data["passed"] === false)
    return "checks failed";
  if (isSentBackReview(e)) return "review sent back";
  if (isPassedReview(e)) return "review passed";
  if (isStop(e)) return `stopped: ${field(e, "reason")}`;
  if (isDecision(e)) return `${field(e, "by")}: ${field(e, "decision")}`;
  return null;
}

export const factoryCatalogue: FactoryCatalogue = {
  kind: "factory",
  events: EVENTS_SQL,
  wording: {
    fields: [
      { name: "id", meaning: "the event's id, 32 hex characters; cite it" },
      { name: "time", meaning: "when it happened, ISO 8601 in UTC" },
      { name: "type", meaning: `what happened, such as ${AGENT_FINISHED}` },
      {
        name: "project",
        meaning: "the project's folder name; eval:<name> for an eval",
      },
      {
        name: "change",
        meaning:
          "the task's issue number; null for an event about the whole outcome or about none",
      },
      {
        name: "delivery",
        meaning:
          "the project and its outcome, <project>/<outcome>; cite it; null for an event that belongs to no outcome",
      },
      { name: "source", meaning: "what recorded it" },
      {
        name: "data",
        meaning: "the event's own fields, which depend on its type",
      },
    ],
    sourcesKey: "sources",
    delivery: {
      // A folder's name and an outcome's file name, each at most 255 characters, and the slash between them.
      maxLength: 511,
      read: "The delivery's name, <project>/<outcome>.",
      facts: "Only this delivery, by its name, <project>/<outcome>.",
    },
    source: {
      deliveries: "Only deliveries with an event from this source.",
      events: "Only events from this source.",
    },
    describeLog:
      "Describes the event log: its fields, its event types with their counts and data fields, the number of events and deliveries, the first and last time, and the sources that recorded them.",
    listDeliveries:
      "Lists deliveries, oldest first: each one's id, which is its name, <project>/<outcome>, its project, tasks by issue number, first and last time, sources, and event counts by type.",
    deliveryFacts:
      "Counts each delivery's build attempts, reviews and their findings, stops and who allowed them, decisions of the Owner and of the Chief, and waits on the Owner, oldest delivery first, each with the event ids to cite, and their totals; {} covers every delivery.",
    factsNeverCut:
      "the totals, most_build_attempts, longest_wait, stop_reasons and stop_kinds",
  },
  retro: {
    accepted: (alias) =>
      `${isStatusSql(alias)} AND ${dataFieldSql(alias, "status")} = 'complete' AND ${dataFieldSql(alias, "by")} = 'owner'`,
    // Any later status takes its place: an outcome reopened after the Owner made it Complete is not accepted.
    settles: isStatusSql,
    noteType: FRICTION_NOTED,
    noteField: "title",
    words: {
      one: "outcome",
      many: "outcomes",
      accepted: "made Complete",
      needs: "causes need at least 2 outcomes made Complete",
    },
  },
  repository: FACTORY_REPO,
  safeFields: (type) => SAFE_FIELDS_OF[type] ?? [],
  neverPublished: (type) => NEVER_PUBLISHED_OF[type] ?? [],
  pullRequestOf,
  isBuildAttempt: (e) =>
    e.type === AGENT_FINISHED && e.data["role"] === "builder",
  whatHappened,
  // An outcome's tasks can be built at the same time.
  changeOf: (e) => e.change,
  isReview,
  isSentBackReview,
  isPassedReview,
  isStop,
  isOwnersStop: (e) => isStop(e) && e.data["whose"] === "owner",
  isDecisionBy: (e, by: Decider) => isDecision(e) && e.data["by"] === by,
  isAllowed: (e) => isDecision(e) && e.data["decision"] === "allowed",
};
