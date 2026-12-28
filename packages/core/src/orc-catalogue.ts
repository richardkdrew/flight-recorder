// orc's catalogue (ADR 0013). It is deprecated: it reads orc's history, such as the site's data set of it and the
// logs `flight seed` writes, and gets no new features.

import type { OrcCatalogue } from "./catalogue.ts";
import { field, type LogEvent } from "./delivery-events.ts";
import { dataFieldSql } from "./log.ts";

const AGENT_FINISHED = "orc.agent.finished.v1";
const CHECKS_RECORDED = "orc.checks.recorded.v1";
const REVIEW_RECORDED = "orc.review.recorded.v1";
const RUN_ESCALATED = "orc.run.escalated.v1";
const COMMAND_FINISHED = "orc.command.finished.v1";
const OWNER_JUDGED = "orc.owner.judged.v1";
const OWNER_DECIDED = "orc.owner.decided.v1";

/** orc's repository, where a proposal from a log of orc's is opened (ADR 0007). */
export const ORC_REPO = "richardkdrew/agentic-orc-factory";

/** The friction notes, which the retro and the export read and filter. */
export const FRICTION_NOTED = "orc.friction.noted.v1";

const isReview = (e: LogEvent, kind: "spec" | "code"): boolean =>
  e.type === REVIEW_RECORDED && e.data["kind"] === kind;

const isSentBackReview = (e: LogEvent): boolean =>
  isReview(e, "code") && e.data["verdict"] === "changes_requested";

const isPassedReview = (e: LogEvent): boolean =>
  isReview(e, "code") && e.data["verdict"] === "pass";

const isEscalation = (e: LogEvent): boolean => e.type === RUN_ESCALATED;

const isCommand = (e: LogEvent): boolean => e.type === COMMAND_FINISHED;

const isDecision = (e: LogEvent): boolean => e.type === OWNER_DECIDED;

const isVerdict = (e: LogEvent): boolean => e.type === OWNER_JUDGED;

/** The SQL condition that the event `alias` is the decision `accepted`. */
const isAcceptedSql = (alias: string): string =>
  `${alias}.type = '${OWNER_DECIDED}' AND ${dataFieldSql(alias, "decision")} = 'accepted'`;

function checksFailed(e: LogEvent): boolean {
  if (e.type !== CHECKS_RECORDED) return false;
  // orc says whether they passed and lists what failed; the synthetic data set counts both instead.
  const failed = e.data["failed"];
  return (
    e.data["passed"] === false || (typeof failed === "number" && failed > 0)
  );
}

function whatHappened(e: LogEvent): string | null {
  if (checksFailed(e)) return "checks failed";
  if (isSentBackReview(e)) return "code review sent back";
  if (isPassedReview(e)) return "code review passed";
  if (isEscalation(e)) return `escalated: ${field(e, "kind")}`;
  if (isCommand(e) && e.data["outcome"] === "stopped")
    return `stopped: ${field(e, "command")}`;
  if (isDecision(e)) return `owner: ${field(e, "decision")}`;
  return null;
}

export const orcCatalogue: OrcCatalogue = {
  kind: "orc",
  events: "events",
  wording: {
    fields: [
      { name: "id", meaning: "the event's id, 32 hex characters; cite it" },
      { name: "time", meaning: "when it happened, ISO 8601 in UTC" },
      {
        name: "type",
        meaning: `what happened, such as ${AGENT_FINISHED}`,
      },
      {
        name: "project",
        meaning: "the project's folder name; eval:<suite> for an eval",
      },
      { name: "change", meaning: "the change's name" },
      {
        name: "delivery",
        meaning:
          "one id per change, from its spec to its merge, 32 hex characters; cite it",
      },
      {
        name: "source",
        meaning: "the factory version that recorded it, orc@<commit>",
      },
      {
        name: "data",
        meaning: "the event's own fields, which depend on its type",
      },
    ],
    sourcesKey: "versions",
    delivery: {
      maxLength: 64,
      read: "The delivery id.",
      facts: "Only this delivery, by its id.",
    },
    source: {
      deliveries: "Only deliveries with an event from this factory version.",
      events: "Only events from this factory version.",
    },
    describeLog:
      "Describes the event log: its fields, its event types with their counts and data fields, the number of events and deliveries, the first and last time, and the factory versions present (newest first).",
    listDeliveries:
      "Lists deliveries, oldest first: each one's id, project, change, first and last time, factory versions, and event counts by type.",
    deliveryFacts:
      "Counts each delivery's build attempts, code review rounds, owner send-backs, escalations and waits on the owner, oldest delivery first, each with the event ids to cite, and their totals; {} covers every delivery.",
    factsNeverCut: "the totals, most_build_attempts and longest_wait",
  },
  retro: {
    accepted: isAcceptedSql,
    // An accepted change stays accepted, so only a later acceptance takes the place of one.
    settles: isAcceptedSql,
    noteType: FRICTION_NOTED,
    noteField: "note",
    words: {
      one: "change",
      many: "changes",
      accepted: "accepted",
      needs: "causes need at least 2 accepted changes",
    },
  },
  repository: ORC_REPO,
  isBuildAttempt: (e) =>
    e.type === AGENT_FINISHED && e.data["agent"] === "engineering",
  whatHappened,
  // A delivery of orc's is one change, whatever name its events give it.
  changeOf: () => null,
  isReview,
  isSentBackReview,
  isPassedReview,
  isEscalation,
  escalationType: RUN_ESCALATED,
  isCommand,
  isTimeout: (e) =>
    e.type === AGENT_FINISHED && e.data["outcome"] === "timed out",
  isDecision,
  isVerdict,
  isAnswer: (e) =>
    isVerdict(e) || (isDecision(e) && e.data["decision"] !== "merged"),
  answerText: (e) => field(e, isVerdict(e) ? "verdict" : "decision"),
};
