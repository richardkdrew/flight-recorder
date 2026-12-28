// The `flight` command's top-level handler: parses arguments, runs a command, and returns the exit code
// (TYPESCRIPT.md section 8): 0 for a result, 1 for an expected failure, 2 for a usage error.

import {
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import * as z from "zod";

import {
  ask,
  ASK_FACTORY_PROMPT_URL,
  ASK_PROMPT_URL,
  exportEvents,
  FACTORY_REPO,
  FLIGHT_RECORDER_REPO,
  PUBLISHED_PROJECT,
  isDay,
  NO_CAUSE_TO_PROPOSE,
  ORC_REPO,
  prepareAnswers,
  propose,
  PROPOSE_FACTORY_PROMPT_URL,
  PROPOSE_PROMPT_URL,
  renderProposal,
  renderProposalNeeds,
  renderRetro,
  retroWithData,
  RETRO_DATA_LIMIT_BYTES,
  RETRO_FACTORY_PROMPT_URL,
  RETRO_PROMPT_URL,
  sortKeys,
  type AskFailure,
  type AskRecord,
  type AskStep,
  type LimitOverrides,
  type LogReader,
  type PrepareFailure,
  type PrepareRecords,
  type PrivateDetail,
  type ProposalFailure,
  type PullRequest,
  type Result,
  type RenderedProposal,
  type RetroFailure,
  type RetroRecord,
  type RetroResult,
} from "@flight/core";

import { clock, loadConfig } from "./config.ts";
import { openDataSet } from "./data-set.ts";
import { anthropicRunner, hasSignIn } from "./model.ts";
import { loadDataSet, seed } from "./seed.ts";
import { openLog } from "./sqlite-log.ts";

export interface Output {
  write(text: string): unknown;
}

export interface CliDeps {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly stdout: Output;
  readonly stderr: Output;
  /**
   * Whether stderr is an interactive terminal. Only then does `flight ask` print what the model wrote when a
   * question stops, since that text can repeat the live log's private notes and stderr sent to a file would keep it.
   * When it is absent the CLI treats stderr as no terminal.
   */
  readonly stderrIsTerminal?: boolean | undefined;
  readonly fetch: typeof fetch;
  /** Tests only: limits other than the defaults. */
  readonly limits?: LimitOverrides | undefined;
  /** Aborted on Ctrl-C. */
  readonly signal?: AbortSignal | undefined;
  /**
   * Reads the owner's one line at a terminal, or gives null when there is no terminal. When it is absent the
   * CLI treats it as no terminal and asks nothing.
   */
  readonly answer?:
    ((signal: AbortSignal) => Promise<string | null>) | undefined;
  /** Runs a program with no shell; when it is absent the CLI runs nothing. */
  readonly run?: CommandRunner | undefined;
}

/** How a program run by `CommandRunner` ended. */
export type CommandResult =
  | {
      readonly kind: "exited";
      readonly code: number;
      readonly stdout: string;
      readonly stderr: string;
    }
  | { readonly kind: "not_found" };

/** Runs `file` with `args` and no shell, `input` on its standard input; rejects when `signal` aborts it. */
export type CommandRunner = (
  file: string,
  args: readonly string[],
  input: string,
  signal: AbortSignal,
) => Promise<CommandResult>;

/** Seconds `gh` may take to open the issue or list the pull requests. */
export const GH_TIMEOUT_SECONDS = 60;

const USAGE = `usage: flight ask "<question>" [--log <file>]
       flight retro [--since <YYYY-MM-DD>] [--log <file>]
       flight propose [--since <YYYY-MM-DD>] [--log <file>]
       flight seed <file>
       flight export <file> [--log <file>]
       flight prepare <data set> <file>

  ask      answers a question about the factory's deliveries from its event log, which it only reads:
           by default $XDG_STATE_HOME/factory/events.db, or ~/.local/state/factory/events.db
  retro    prints a Markdown retro of the last 5 outcomes the Owner made Complete, or of those made
           Complete since a day in UTC (at most the 20 most recent), from the same log, which it
           only reads; on a log of orc's it covers accepted changes instead
  propose  prints the same retro, then one proposal for the factory drafted from its causes; at a
           terminal it asks, and only when you answer yes opens it as an issue on
           ${FACTORY_REPO}, or on ${ORC_REPO}
           for a log of orc's
  seed     writes the synthetic data set into a new log at <file>
  export   writes ${PUBLISHED_PROJECT}'s own events to <file>, private detail removed and each linked to its
           pull request on ${FLIGHT_RECORDER_REPO}, from the factory's log, the same
           one ask reads, or from a log of orc's given with --log; it never commits the file
  prepare  answers the site's suggested questions and runs the retro over a published data set, as
           export writes it, and writes them to <file> as JSON; it never publishes the file
`;

const EXIT_CANCELLED = 130;

// Control characters, except tab and newline, so model text cannot drive the terminal.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

/** Text from outside the program, with terminal control characters removed. */
export function clean(text: string): string {
  return text.replace(CONTROL, "");
}

// Text from outside the program on one line: every run of whitespace, tabs and newlines included, becomes one space.
const oneLine = (text: string): string => clean(text).replace(/\s+/g, " ");

export async function runCli(
  argv: readonly string[],
  deps: CliDeps,
): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        log: { type: "string" },
        since: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    return usageError(
      deps,
      error instanceof Error ? error.message : String(error),
    );
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;
  if (values.help) {
    deps.stdout.write(USAGE);
    return 0;
  }
  if (
    command !== "retro" &&
    command !== "propose" &&
    values.since !== undefined
  ) {
    return usageError(deps, "only retro and propose take --since");
  }
  if (command === "retro" || command === "propose") {
    if (rest.length > 0) {
      return usageError(
        deps,
        `${command} takes no arguments: flight ${command} [--since <YYYY-MM-DD>]`,
      );
    }
    if (values.since !== undefined && !isDay(values.since)) {
      return usageError(
        deps,
        `--since takes a day as YYYY-MM-DD, such as 2026-11-01, not '${oneLine(values.since)}'`,
      );
    }
    return command === "retro"
      ? retroCommand(values.since, values.log, deps)
      : proposeCommand(values.since, values.log, deps);
  }
  if (command === "ask") {
    const [question, ...extra] = rest;
    if (question === undefined || question.trim() === "" || extra.length > 0) {
      return usageError(
        deps,
        'ask takes one question, in quotes: flight ask "<question>"',
      );
    }
    return askCommand(question, values.log, deps);
  }
  if (command === "seed") {
    const [file, ...extra] = rest;
    if (
      file === undefined ||
      file === "" ||
      extra.length > 0 ||
      values.log !== undefined
    ) {
      return usageError(deps, "seed takes one file: flight seed <file>");
    }
    return seedCommand(file, deps);
  }
  if (command === "export") {
    const [file, ...extra] = rest;
    if (file === undefined || file === "" || extra.length > 0) {
      return usageError(
        deps,
        "export takes one file: flight export <file> [--log <file>]",
      );
    }
    return exportCommand(file, values.log, deps);
  }
  if (command === "prepare") {
    const [dataSet, file, ...extra] = rest;
    if (
      dataSet === undefined ||
      dataSet === "" ||
      file === undefined ||
      file === "" ||
      extra.length > 0 ||
      values.log !== undefined
    ) {
      return usageError(
        deps,
        "prepare takes two files and no flags: flight prepare <data set> <file>",
      );
    }
    return prepareCommand(dataSet, file, deps);
  }
  return usageError(
    deps,
    command === undefined
      ? "no command given"
      : `unknown command '${clean(command)}'`,
  );
}

function usageError(deps: CliDeps, message: string): number {
  deps.stderr.write(`flight: ${message}\n\n${USAGE}`);
  return 2;
}

async function askCommand(
  question: string,
  log: string | undefined,
  deps: CliDeps,
): Promise<number> {
  const config = loadConfig(deps.env);
  const opened = openOrSay(log ?? config.factoryLogPath, deps);
  if (!opened.ok) return 1;
  try {
    if (!(await hasCredential(config.apiKey, deps))) return 1;
    const result = await ask(question, {
      log: opened.value.reader,
      model: anthropicRunner(config.apiKey, deps.fetch),
      prompt: readFileSync(ASK_PROMPT_URL, "utf8"),
      factoryPrompt: readFileSync(ASK_FACTORY_PROMPT_URL, "utf8"),
      clock,
      signal: deps.signal,
      limits: deps.limits,
    });
    if (result.ok) {
      const outcome = result.value;
      if (outcome.kind === "answer") {
        const text = clean(outcome.text).trimEnd();
        deps.stdout.write(`${text}\n`);
        deps.stdout.write(`cited: ${outcome.cites.join(", ")}\n`);
      } else {
        deps.stdout.write(`not enough data yet: ${oneLine(outcome.needs)}\n`);
      }
      deps.stderr.write(recordLine(outcome.record));
      return 0;
    }
    deps.stderr.write(`${failureLine(result.error)}\n`);
    writeStopDetail(result.error, deps, deps.stderrIsTerminal === true);
    deps.stderr.write(recordLine(result.error.record));
    return result.error.kind === "cancelled" ? EXIT_CANCELLED : 1;
  } finally {
    opened.value.close();
  }
}

/** The line for a model command with neither an API key nor the Anthropic CLI's sign-in (AC106). */
export const NO_CREDENTIAL_LINE =
  "flight: ANTHROPIC_API_KEY is not set and there is no Anthropic CLI sign-in; set ANTHROPIC_API_KEY or run ant auth login";

/**
 * Whether a model command has a credential: the key when it is set, or else the Anthropic CLI's sign-in, which the SDK
 * then finds on its own. When there is none, or the sign-in cannot be read, it says so on stderr.
 */
async function hasCredential(
  apiKey: string | undefined,
  deps: CliDeps,
): Promise<boolean> {
  if (apiKey !== undefined) return true;
  const signIn = await hasSignIn();
  if (!signIn.ok) {
    deps.stderr.write(
      `flight: could not read the Anthropic CLI sign-in: ${oneLine(signIn.error)}\n`,
    );
    return false;
  }
  if (!signIn.value) {
    deps.stderr.write(`${NO_CREDENTIAL_LINE}\n`);
    return false;
  }
  return true;
}

/** Opens the log at `path`, or says on stderr why it cannot. */
function openOrSay(path: string, deps: CliDeps): ReturnType<typeof openLog> {
  const opened = openLog(path);
  if (!opened.ok) {
    deps.stderr.write(
      opened.error.kind === "missing"
        ? `flight: no event log at ${path}\n`
        : `flight: ${path} is not an event log: ${opened.error.message}\n`,
    );
  }
  return opened;
}

async function retroCommand(
  since: string | undefined,
  log: string | undefined,
  deps: CliDeps,
): Promise<number> {
  const config = loadConfig(deps.env);
  const opened = openOrSay(log ?? config.factoryLogPath, deps);
  if (!opened.ok) return 1;
  try {
    if (!(await hasCredential(config.apiKey, deps))) return 1;
    return await runRetro(opened.value.reader, config.apiKey, since, deps);
  } finally {
    opened.value.close();
  }
}

async function runRetro(
  log: LogReader,
  apiKey: string | undefined,
  since: string | undefined,
  deps: CliDeps,
): Promise<number> {
  const run = await retroWithData(
    {
      log,
      model: anthropicRunner(apiKey, deps.fetch),
      prompt: readFileSync(RETRO_PROMPT_URL, "utf8"),
      factoryPrompt: readFileSync(RETRO_FACTORY_PROMPT_URL, "utf8"),
      clock,
      signal: deps.signal,
      limits: deps.limits,
    },
    { since },
  );
  return printRetro(run.result, run.firstAttempt, deps);
}

/**
 * Prints the retro and its stderr lines, and returns the exit code `flight retro` gives it: the first attempt's
 * record line when the retro was asked once more, then the failure line when it failed, then its own record line.
 */
function printRetro(
  result: RetroResult,
  firstAttempt: RetroRecord | null,
  deps: CliDeps,
): number {
  deps.stdout.write(renderRetro(result));
  if (firstAttempt) deps.stderr.write(recordLine(firstAttempt));
  const record = result.ok ? result.value.record : result.error.record;
  if (!result.ok) deps.stderr.write(`${retroFailureLine(result.error)}\n`);
  if (record) deps.stderr.write(recordLine(record));
  if (result.ok) return 0;
  return result.error.kind === "cancelled" ? EXIT_CANCELLED : 1;
}

async function proposeCommand(
  since: string | undefined,
  log: string | undefined,
  deps: CliDeps,
): Promise<number> {
  const config = loadConfig(deps.env);
  const opened = openOrSay(log ?? config.factoryLogPath, deps);
  if (!opened.ok) return 1;
  let drafted: RenderedProposal;
  try {
    if (!(await hasCredential(config.apiKey, deps))) return 1;
    const result = await propose(
      {
        log: opened.value.reader,
        model: anthropicRunner(config.apiKey, deps.fetch),
        prompt: readFileSync(RETRO_PROMPT_URL, "utf8"),
        factoryPrompt: readFileSync(RETRO_FACTORY_PROMPT_URL, "utf8"),
        proposePrompt: readFileSync(PROPOSE_PROMPT_URL, "utf8"),
        factoryProposePrompt: readFileSync(PROPOSE_FACTORY_PROMPT_URL, "utf8"),
        clock,
        signal: deps.signal,
        limits: deps.limits,
      },
      { since },
    );
    const code = printRetro(result.retro, result.retroFirstAttempt, deps);
    const { proposal } = result;
    if (proposal === null) {
      // The retro printed no cause: say so when it printed the section, and end as flight retro does.
      if (result.retro.ok && result.retro.value.kind === "retro") {
        deps.stdout.write(`\n${NO_CAUSE_TO_PROPOSE}\n`);
      }
      return code;
    }
    if (!proposal.ok) {
      deps.stderr.write(`${proposalFailureLine(proposal.error)}\n`);
      deps.stderr.write(recordLine(proposal.error.record));
      return proposal.error.kind === "cancelled" ? EXIT_CANCELLED : 1;
    }
    const outcome = proposal.value;
    if (outcome.kind === "not_enough_data") {
      deps.stdout.write(`\n${renderProposalNeeds(outcome.needs)}`);
      deps.stderr.write(recordLine(outcome.record));
      return 0;
    }
    drafted = renderProposal(outcome.proposal);
    deps.stdout.write(`\n${drafted.markdown}`);
    deps.stderr.write(recordLine(outcome.record));
  } finally {
    opened.value.close();
  }
  return offerIssue(drafted, deps);
}

/** Asks whether to open the proposal as an issue, and opens it only on `y` or `yes` (ADR 0007). */
async function offerIssue(
  drafted: RenderedProposal,
  deps: CliDeps,
): Promise<number> {
  const noTerminal = "not opened: confirm at a terminal to open it as an issue";
  if (!deps.answer || !deps.run) {
    deps.stderr.write(`${noTerminal}\n`);
    return 0;
  }
  deps.stderr.write(
    `Open this proposal as an issue on ${drafted.repository}? [y/N] `,
  );
  let answer: string | null;
  try {
    answer = await deps.answer(deps.signal ?? new AbortController().signal);
  } catch (error) {
    if (deps.signal?.aborted) return cancelled(deps);
    throw error;
  }
  if (deps.signal?.aborted) return cancelled(deps);
  if (answer === null) {
    deps.stderr.write(`\n${noTerminal}\n`);
    return 0;
  }
  if (!/^y(?:es)?$/i.test(answer.trim())) {
    deps.stderr.write("not opened\n");
    return 0;
  }
  return openIssue(drafted, deps.run, deps);
}

function cancelled(deps: CliDeps): number {
  deps.stderr.write("\nstopped: cancelled\n");
  return EXIT_CANCELLED;
}

/** Runs `gh issue create` once, with no shell, the body on its standard input and a timeout of its own. */
async function openIssue(
  drafted: RenderedProposal,
  run: CommandRunner,
  deps: CliDeps,
): Promise<number> {
  const args = [
    "issue",
    "create",
    "--repo",
    drafted.repository,
    "--title",
    drafted.title,
    "--body-file",
    "-",
  ];
  const timeout = AbortSignal.timeout(GH_TIMEOUT_SECONDS * 1000);
  const signal = deps.signal
    ? AbortSignal.any([timeout, deps.signal])
    : timeout;
  const stopped = (why: string): number => {
    deps.stderr.write(`stopped: could not open the issue: ${why}\n`);
    return 1;
  };
  let result: CommandResult;
  try {
    result = await run("gh", args, drafted.body, signal);
  } catch (error) {
    if (deps.signal?.aborted) {
      deps.stderr.write("stopped: cancelled\n");
      return EXIT_CANCELLED;
    }
    if (timeout.aborted) {
      return stopped(
        `gh did not finish within ${String(GH_TIMEOUT_SECONDS)} seconds`,
      );
    }
    return stopped(
      oneLine(error instanceof Error ? error.message : String(error)),
    );
  }
  if (result.kind === "not_found") {
    return stopped(
      "gh, the GitHub CLI, was not found; install it and run gh auth login, or copy the proposal above",
    );
  }
  if (result.code !== 0) {
    const why = firstLine(result.stderr);
    return stopped(
      `gh exited with code ${String(result.code)}${why === "" ? "" : `: ${why}`}`,
    );
  }
  const url = firstLine(result.stdout);
  deps.stdout.write(
    `opened: ${url === "" ? "(gh printed no address)" : url}\n`,
  );
  return 0;
}

/** The first line of a program's output that is not blank, on one line, cut to a readable length. */
function firstLine(text: string): string {
  const line = text.split(/\r?\n/).find((l) => l.trim() !== "") ?? "";
  return oneLine(line).trim().slice(0, 300);
}

/** What the filter found, naming only a change's or a project's own name in full (AC20), never a path or an address. */
function privateDetailText(detail: PrivateDetail): string {
  switch (detail.kind) {
    case "change":
      return `it names ${oneLine(detail.name)}`;
    case "project":
      return `it holds private detail: the project ${oneLine(detail.name)}`;
    case "path":
      return "it holds private detail: a path";
    case "email":
      return "it holds private detail: an email address";
  }
}

function proposalFailureLine(failure: ProposalFailure): string {
  switch (failure.kind) {
    case "withheld":
      return failure.failed.length === 0
        ? "proposal withheld: it cited nothing"
        : `proposal withheld: ${failure.failed.map(shortId).join(", ")}`;
    case "private_detail":
      return `proposal withheld: ${privateDetailText(failure.detail)}`;
    case "timeout":
      return `stopped: no answer within ${String(failure.seconds)} seconds`;
    case "bad_reply":
      return "stopped: the model's reply was not in the expected form";
    case "cancelled":
      return "stopped: cancelled";
    case "model_error":
      return `stopped: the model call failed: ${oneLine(failure.message)}`;
    case "budget_spent":
      return BUDGET_SPENT_LINE;
  }
}

/** The CLI passes no spending ledger, so it never sees this; every failure kind still has its line. */
const BUDGET_SPENT_LINE = "stopped: today's spending cap is reached";

function retroFailureLine(failure: RetroFailure): string {
  switch (failure.kind) {
    case "withheld":
      return failure.failed.length === 0
        ? "causes withheld: it cited nothing"
        : `causes withheld: ${failure.failed.map(shortId).join(", ")}`;
    case "data_too_large":
      return `stopped: the retro's data is ${String(Math.ceil(failure.bytes / 1000))} KB, over the ${String(RETRO_DATA_LIMIT_BYTES / 1000)} KB limit for one request; choose a later --since`;
    case "timeout":
      return `stopped: no answer within ${String(failure.seconds)} seconds`;
    case "bad_reply":
      return "stopped: the model's reply was not in the expected form";
    case "cancelled":
      return "stopped: cancelled";
    case "model_error":
      return `stopped: the model call failed: ${oneLine(failure.message)}`;
    case "budget_spent":
      return BUDGET_SPENT_LINE;
  }
}

const shortId = (id: string): string => oneLine(id).slice(0, 80);

function failureLine(failure: AskFailure): string {
  switch (failure.kind) {
    case "withheld": {
      if (failure.failed.length === 0)
        return "answer withheld: it cited nothing";
      const ids = failure.failed.map(
        (f) =>
          `${shortId(f.id)} (${f.reason === "not_in_log" ? "not in the log" : "no tool returned it for this question"})`,
      );
      return `answer withheld: ${ids.join(", ")}`;
    }
    case "call_cap":
      return `stopped: reached the limit of ${String(failure.calls)} model calls for one question`;
    case "timeout":
      return `stopped: no answer within ${String(failure.seconds)} seconds`;
    case "bad_reply":
      return "stopped: the model's reply was not in the expected form";
    case "cancelled":
      return "stopped: cancelled";
    case "model_error":
      return `stopped: the model call failed: ${oneLine(failure.message)}`;
    case "budget_spent":
      return BUDGET_SPENT_LINE;
  }
}

/** Says on stderr that what the model wrote is not shown, when there is something to show. */
const NOT_SHOWN =
  "the model's calls and reply are not shown: stderr is not a terminal\n";

/**
 * What the model did in a question that stopped, so the stop shows its own cause: each model call's tool calls with
 * their inputs and any text it wrote, then, for a reply rejected as not in the expected form, that reply as it came.
 * It follows the failure line, which stays the first line about the failure, and comes before the record line.
 * A withheld answer's own text stays unshown, as withheld. Nothing is printed for Ctrl-C, which the person asking
 * chose. When `show` is false, as for `flight ask` with stderr not a terminal, it says only that they are not shown,
 * since what the model wrote can repeat the log's private notes.
 */
function writeStopDetail(
  failure: AskFailure,
  deps: CliDeps,
  show: boolean,
): void {
  if (failure.kind === "cancelled") return;
  if (failure.steps.length === 0 && failure.kind !== "bad_reply") return;
  if (!show) {
    deps.stderr.write(NOT_SHOWN);
    return;
  }
  writeSteps(failure.steps, failure.kind === "withheld", deps);
  writeRejectedReply(failure, deps);
}

/** Each model call's tool calls and text, between two marker lines; the last call is not shown when `withheld`. */
function writeSteps(
  steps: readonly AskStep[],
  withheld: boolean,
  deps: CliDeps,
): void {
  if (steps.length === 0) return;
  const lines = [`--- the model's calls (${String(steps.length)}) ---`];
  steps.forEach((step, at) => {
    const n = `call ${String(at + 1)}`;
    if (withheld && at === steps.length - 1) {
      lines.push(`${n}: the answer, withheld, so not shown`);
      return;
    }
    for (const call of step.tools) {
      lines.push(
        `${n}: ${oneLine(call.name)} ${oneLine(JSON.stringify(call.input ?? null))}`,
      );
    }
    const text = clean(step.text).trimEnd();
    if (text !== "") lines.push(`${n} text: ${text}`);
    if (step.tools.length === 0 && text === "") lines.push(`${n}: (nothing)`);
  });
  lines.push("--- end of the model's calls ---");
  deps.stderr.write(`${lines.join("\n")}\n`);
}

/**
 * For a reply rejected as not in the expected form, its text as it came, between two marker lines, so the cause
 * can be seen. `flight retro` does not call it, since AC13 keeps a rejected retro reply's text off its output;
 * `flight prepare` does, since its data set is published.
 */
function writeRejectedReply(
  failure: AskFailure | RetroFailure,
  deps: CliDeps,
): void {
  if (failure.kind !== "bad_reply") return;
  const text = clean(failure.text).trimEnd();
  deps.stderr.write(
    `--- the model's reply (stop_reason: ${oneLine(failure.stopReason ?? "none")}) ---\n` +
      `${text === "" ? "(no text)" : text}\n` +
      "--- end of the model's reply ---\n",
  );
}

/** The one line about each question or retro (AGENT-APPS.md section 7), without cost for now. */
export function recordLine(record: AskRecord | RetroRecord): string {
  const fields = [
    `model=${record.model}`,
    `prompt=${record.promptHash.slice(0, 12)}`,
    `calls=${String(record.calls)}`,
    `tokens_in=${String(record.inputTokens)}`,
    `tokens_out=${String(record.outputTokens)}`,
    `seconds=${record.seconds.toFixed(1)}`,
    `tools=${record.tools.length > 0 ? record.tools.map(shortId).join(",") : "none"}`,
    `outcome=${record.outcome}`,
  ];
  return `flight: ${fields.join(" ")}\n`;
}

function seedCommand(file: string, deps: CliDeps): number {
  const result = seed(file, loadDataSet());
  if (!result.ok) {
    deps.stderr.write(
      result.error.kind === "exists"
        ? `flight: ${file} exists; flight seed writes only a new file and has left it unchanged\n`
        : `flight: could not write ${file}: ${result.error.message}\n`,
    );
    return 1;
  }
  deps.stdout.write(
    `wrote ${String(result.value)} synthetic events to ${file}\n`,
  );
  return 0;
}

/** `gh pr list --json number,headRefName`'s output: a list of pull requests, each with a number and a branch. */
const GhPullRequests = z.array(
  z.object({ number: z.number().int().positive(), headRefName: z.string() }),
);

type PullRequestsFailure =
  | { readonly kind: "cancelled" }
  | { readonly kind: "failed"; readonly why: string };

/** `flight export <file>`: writes Flight Recorder's own events to `file` (ADR 0008, ADR 0016), and never commits it. */
async function exportCommand(
  file: string,
  log: string | undefined,
  deps: CliDeps,
): Promise<number> {
  const config = loadConfig(deps.env);
  const logPath = log ?? config.factoryLogPath;
  const isLog = isLogFile(file, logPath);
  if (!isLog.ok) return checkFailed(isLog.error, deps);
  if (isLog.value) {
    deps.stderr.write(
      `flight: ${clean(file)} is the event log or one of its files; flight export writes to another file and has left it unchanged\n`,
    );
    return 1;
  }
  const opened = openOrSay(logPath, deps);
  if (!opened.ok) return 1;
  let result;
  try {
    result = await exportEvents(opened.value.reader, () =>
      listPullRequests(deps),
    );
  } finally {
    opened.value.close();
  }
  if (!result.ok) {
    const failure = result.error;
    switch (failure.kind) {
      case "empty":
        deps.stderr.write(
          `nothing to export: the log holds no event of ${PUBLISHED_PROJECT}\n`,
        );
        return 1;
      case "bad_data":
        deps.stderr.write(
          `stopped: the event ${shortId(failure.id)} has data that is not JSON\n`,
        );
        return 1;
      case "pull_requests":
        if (failure.error.kind === "cancelled") {
          deps.stderr.write("stopped: cancelled\n");
          return EXIT_CANCELLED;
        }
        deps.stderr.write(
          `stopped: could not read the pull requests: ${failure.error.why}\n`,
        );
        return 1;
    }
  }
  const exported = result.value;
  const { filtered } = exported;
  const written = replaceFile(
    file,
    `${exported.lines.join("\n")}\n`,
    ".flight-export-",
  );
  if (!written.ok) {
    deps.stderr.write(
      `flight: could not write ${clean(file)}: ${oneLine(written.message)}\n`,
    );
    return 1;
  }
  const lines = [
    `wrote ${String(exported.events)} events from ${String(exported.deliveries)} deliveries of ${PUBLISHED_PROJECT} to ${clean(file)}`,
    `removed private detail from ${String(filtered.changed)} of ${String(filtered.count)} ${filtered.what}`,
    ...(exported.unlinked > 0
      ? [`no pull request for ${String(exported.unlinked)} events`]
      : []),
    "nothing is committed: read it, then commit it yourself",
  ];
  deps.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

/**
 * `flight prepare <data set> <file>`: answers the suggested questions and runs the retro over a published data
 * set, and writes them to `file` as one JSON object (ADR 0010). It writes nothing else, and never publishes.
 */
async function prepareCommand(
  dataSetPath: string,
  file: string,
  deps: CliDeps,
): Promise<number> {
  const config = loadConfig(deps.env);
  const opened = openDataSet(dataSetPath);
  if (!opened.ok) {
    const failure = opened.error;
    switch (failure.kind) {
      case "missing":
        deps.stderr.write(`flight: no data set at ${clean(dataSetPath)}\n`);
        return 1;
      case "unreadable":
        deps.stderr.write(
          `flight: could not read ${clean(dataSetPath)}: ${oneLine(failure.message)}\n`,
        );
        return 1;
      case "bad_line":
        deps.stderr.write(
          `stopped: ${clean(dataSetPath)} line ${String(failure.line)} is not an event of the published data set\n`,
        );
        return 1;
      case "empty":
        deps.stderr.write(
          `nothing to prepare: ${clean(dataSetPath)} holds no events\n`,
        );
        return 1;
    }
  }
  const dataSet = opened.value;
  let result;
  try {
    // Checked before any request, since the file is replaced at the end.
    const isDataSet = isSameFile(file, dataSetPath);
    if (!isDataSet.ok) return checkFailed(isDataSet.error, deps);
    if (isDataSet.value) {
      deps.stderr.write(
        `flight: ${clean(file)} is the data set; flight prepare writes to another file and has left it unchanged\n`,
      );
      return 1;
    }
    if (!(await hasCredential(config.apiKey, deps))) return 1;
    result = await prepareAnswers(
      {
        log: dataSet.log.reader,
        model: anthropicRunner(config.apiKey, deps.fetch),
        askPrompt: readFileSync(ASK_PROMPT_URL, "utf8"),
        askFactoryPrompt: readFileSync(ASK_FACTORY_PROMPT_URL, "utf8"),
        retroPrompt: readFileSync(RETRO_PROMPT_URL, "utf8"),
        retroFactoryPrompt: readFileSync(RETRO_FACTORY_PROMPT_URL, "utf8"),
        clock,
        signal: deps.signal,
        limits: deps.limits,
      },
      { events: dataSet.events, sha256: dataSet.sha256 },
    );
  } finally {
    dataSet.log.close();
  }
  if (!result.ok) return prepareFailed(result.error, deps);

  const { prepared, records } = result.value;
  printRecords(records, deps);
  const written = replaceFile(
    file,
    `${JSON.stringify(sortKeys(prepared), null, 2)}\n`,
    ".flight-prepare-",
  );
  if (!written.ok) {
    deps.stderr.write(
      `flight: could not write ${clean(file)}: ${oneLine(written.message)}\n`,
    );
    return 1;
  }
  deps.stdout.write(
    `prepared ${String(prepared.answers.length)} answers and the retro from ${String(dataSet.events)} events of ${clean(dataSetPath)} into ${clean(file)}\n` +
      "nothing is published: read it, then copy it to the site's repository yourself\n",
  );
  return 0;
}

function printRecords(records: PrepareRecords, deps: CliDeps): void {
  for (const record of records) deps.stderr.write(recordLine(record));
}

/**
 * Says which step failed and the line `flight ask` or `flight retro` gives its failure, after the earlier steps'
 * record lines. Ctrl-C prints only `stopped: cancelled`: no records, no step, no detail.
 */
function prepareFailed(failure: PrepareFailure, deps: CliDeps): number {
  if (failure.failure.kind === "cancelled") {
    deps.stderr.write("stopped: cancelled\n");
    return EXIT_CANCELLED;
  }
  printRecords(failure.records, deps);
  if (failure.kind === "question") {
    deps.stderr.write(`could not prepare: "${clean(failure.question)}"\n`);
    deps.stderr.write(`${failureLine(failure.failure)}\n`);
    // Shown wherever stderr goes: the data set is published, so what the model wrote from it is public.
    writeStopDetail(failure.failure, deps, true);
    deps.stderr.write(recordLine(failure.failure.record));
  } else {
    deps.stderr.write("could not prepare: the retro\n");
    deps.stderr.write(`${retroFailureLine(failure.failure)}\n`);
    writeRejectedReply(failure.failure, deps);
    if (failure.failure.record) {
      deps.stderr.write(recordLine(failure.failure.record));
    }
  }
  return 1;
}

/** Runs `gh pr list` once, with no shell and a timeout of its own, and checks what it prints. */
async function listPullRequests(
  deps: CliDeps,
): Promise<Result<readonly PullRequest[], PullRequestsFailure>> {
  const failed = (why: string): Result<never, PullRequestsFailure> => ({
    ok: false,
    error: { kind: "failed", why },
  });
  if (!deps.run) return failed("this run cannot start gh");
  const args = [
    "pr",
    "list",
    "--repo",
    FLIGHT_RECORDER_REPO,
    "--state",
    "all",
    "--limit",
    "1000",
    "--json",
    "number,headRefName",
  ];
  const timeout = AbortSignal.timeout(GH_TIMEOUT_SECONDS * 1000);
  const signal = deps.signal
    ? AbortSignal.any([timeout, deps.signal])
    : timeout;
  let result: CommandResult;
  try {
    result = await deps.run("gh", args, "", signal);
  } catch (error) {
    if (deps.signal?.aborted) {
      return { ok: false, error: { kind: "cancelled" } };
    }
    if (timeout.aborted) {
      return failed(
        `gh did not finish within ${String(GH_TIMEOUT_SECONDS)} seconds`,
      );
    }
    return failed(
      oneLine(error instanceof Error ? error.message : String(error)),
    );
  }
  if (result.kind === "not_found") {
    return failed(
      "gh, the GitHub CLI, was not found; install it and run gh auth login",
    );
  }
  if (result.code !== 0) {
    const why = firstLine(result.stderr);
    return failed(
      `gh exited with code ${String(result.code)}${why === "" ? "" : `: ${why}`}`,
    );
  }
  let value: unknown;
  try {
    value = JSON.parse(result.stdout);
  } catch {
    return failed("gh printed something other than JSON");
  }
  const parsed = GhPullRequests.safeParse(value);
  if (!parsed.success) {
    return failed(
      "gh printed something other than a list of pull requests, each with a whole number and a head branch",
    );
  }
  return { ok: true, value: parsed.data };
}

/** A path the file-identity check could not look at, and why. */
export interface CheckFailure {
  readonly path: string;
  readonly message: string;
}

/** Says on stderr which path could not be checked, and returns the exit code of an expected failure. */
function checkFailed(failure: CheckFailure, deps: CliDeps): number {
  deps.stderr.write(
    `flight: could not check ${clean(failure.path)}: ${oneLine(failure.message)}\n`,
  );
  return 1;
}

/**
 * Whether writing `file` would replace the log at `log` or a file SQLite keeps beside it: the same path once
 * resolved, or, where both exist, the same file on disk (a link to it, or another case of its name on a
 * case-insensitive disk). It fails as `isSameFile` does.
 */
export function isLogFile(
  file: string,
  log: string,
): Result<boolean, CheckFailure> {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    const same = isSameFile(file, log + suffix);
    if (!same.ok || same.value) return same;
  }
  return { ok: true, value: false };
}

/**
 * Whether the output path `file` and `other` are one file: the same path once resolved, or, where both exist, the
 * same file on disk (a link to it, or another case of its name on a case-insensitive disk). It fails when the
 * system will not say, or when `file` runs through a file, where nothing could be written.
 */
export function isSameFile(
  file: string,
  other: string,
): Result<boolean, CheckFailure> {
  const filePath = resolve(file);
  const otherPath = resolve(other);
  if (filePath === otherPath) return { ok: true, value: true };
  let fileStat;
  try {
    // Without `throwIfNoEntry: false`, which hides a path that runs through a file (ENOTDIR) as well as a missing one.
    fileStat = statSync(filePath);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { ok: true, value: false };
    }
    return cannotCheck(file, error);
  }
  try {
    const otherStat = statSync(otherPath, { throwIfNoEntry: false });
    return {
      ok: true,
      value: otherStat?.dev === fileStat.dev && otherStat.ino === fileStat.ino,
    };
  } catch (error) {
    return cannotCheck(other, error);
  }
}

function cannotCheck(
  path: string,
  error: unknown,
): Result<never, CheckFailure> {
  const message = error instanceof Error ? error.message : String(error);
  return { ok: false, error: { path, message } };
}

/**
 * Writes `text` to a new file in a folder beside `file`, named from `prefix`, and renames it over `file`, so a
 * failure never leaves a half-written file and an earlier one is replaced in one step.
 */
function replaceFile(
  file: string,
  text: string,
  prefix: string,
): { readonly ok: true } | { readonly ok: false; readonly message: string } {
  let temp: string | undefined;
  try {
    temp = mkdtempSync(join(dirname(file), prefix));
    const staged = join(temp, basename(file));
    writeFileSync(staged, text, { flag: "wx" });
    renameSync(staged, file);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  } finally {
    if (temp !== undefined) rmSync(temp, { recursive: true, force: true });
  }
}
