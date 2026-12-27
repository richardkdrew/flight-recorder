// The public entry of @flight/core: the agent that answers questions about the factory's event log,
// the retro over its latest accepted deliveries, the one proposal drafted from a retro's causes, the curated
// export of Flight Recorder's own events, and the site's prepared answers over that export.

export { ask, MODEL } from "./ask.ts";
export type {
  AskDeps,
  AskFailure,
  AskOutcome,
  AskRecord,
  AskStep,
} from "./ask.ts";
export type { CitationFailure } from "./citations.ts";
export { FACTORY_REPO } from "./factory-catalogue.ts";
export type { FactoryDeliveryFacts } from "./factory-facts.ts";
export {
  BYTE_CAP,
  DEFAULT_LIMITS,
  DELIVERY_FACTS_BYTE_CAP,
  RETRO_DATA_LIMIT_BYTES,
  RETRO_LAST,
  RETRO_MOST,
  RETRO_OUTPUT_TOKENS,
  ROW_CAP,
} from "./limits.ts";
export type { LimitOverrides, Limits } from "./limits.ts";
export type { RetroCounts, RetroRow, RetroStop } from "./delivery-events.ts";
export { projectName } from "./log.ts";
export type { ModelRequest, ModelRunner, RunnableTool } from "./model.ts";
export { ORC_REPO } from "./orc-catalogue.ts";
export { ANSWER_TOOL, Reply, REPLY_JSON_SCHEMA } from "./reply.ts";
export type { LogReader, SqlValue } from "./log.ts";
export type { Result } from "./result.ts";
export {
  isDay,
  retro,
  RETRO_REPLY_JSON_SCHEMA,
  retroWithData,
} from "./retro.ts";
export type {
  FactoryRetroChange,
  FactoryRetroFacts,
  OrcRetroFacts,
  RetroCause,
  RetroChange,
  RetroDeps,
  RetroFacts,
  RetroFailure,
  RetroItem,
  RetroNote,
  RetroOptions,
  RetroOutcome,
  RetroProgress,
  RetroRecord,
  RetroResult,
  RetroRun,
} from "./retro.ts";
export {
  costUsd,
  LONG_CONTEXT_FACTOR,
  LONG_CONTEXT_TOKENS,
  PRICES,
} from "./spending.ts";
export type { Price, Spending, Usage } from "./spending.ts";
export { renderRetro } from "./retro-markdown.ts";
export { propose } from "./propose.ts";
export type {
  Proposal,
  ProposalFailure,
  ProposalOutcome,
  ProposalResult,
  ProposeDeps,
  ProposeResult,
} from "./propose.ts";
export {
  NO_CAUSE_TO_PROPOSE,
  renderProposal,
  renderProposalNeeds,
} from "./propose-markdown.ts";
export type { RenderedProposal } from "./propose-markdown.ts";
export { findPrivateDetail, removePrivateDetail } from "./private-detail.ts";
export type { PrivateDetail } from "./private-detail.ts";
export {
  exportEvents,
  FLIGHT_RECORDER_REPO,
  PUBLISHED_PROJECT,
  pullRequestUrl,
} from "./export.ts";
export type { ExportFailure, Exported, PullRequest } from "./export.ts";
export {
  prepareAnswers,
  PREPARED_FORMAT,
  SUGGESTED_QUESTIONS,
} from "./prepare.ts";
export type {
  Citation,
  Prepared,
  PreparedAnswer,
  PreparedDataSet,
  PreparedRetro,
  PrepareDeps,
  PrepareFailure,
  PrepareRecords,
  PrepareResult,
} from "./prepare.ts";
export { sortKeys } from "./sort-keys.ts";

/** Where the proposal's prompt for a log of orc's lives; the entry point reads it and passes its text to `propose`. */
export const PROPOSE_PROMPT_URL = new URL(
  "../prompts/propose.md",
  import.meta.url,
);

/** Where the proposal's prompt for the factory's log lives; it goes to `propose` as `factoryProposePrompt`. */
export const PROPOSE_FACTORY_PROMPT_URL = new URL(
  "../prompts/propose-factory.md",
  import.meta.url,
);

/** Where the agent's prompt for a log of orc's lives; the entry point reads it and passes its text to `ask`. */
export const ASK_PROMPT_URL = new URL("../prompts/ask.md", import.meta.url);

/** Where the agent's prompt for the factory's log lives; the entry point passes its text to `ask` as `factoryPrompt`. */
export const ASK_FACTORY_PROMPT_URL = new URL(
  "../prompts/ask-factory.md",
  import.meta.url,
);

/** Where the retro's prompt for a log of orc's lives; the entry point reads it and passes its text to `retro`. */
export const RETRO_PROMPT_URL = new URL("../prompts/retro.md", import.meta.url);

/** Where the retro's prompt for the factory's log lives; it goes to `retro` and `propose` as `factoryPrompt`. */
export const RETRO_FACTORY_PROMPT_URL = new URL(
  "../prompts/retro-factory.md",
  import.meta.url,
);
