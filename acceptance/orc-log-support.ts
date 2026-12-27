// What `flight ask`, `flight retro` and `flight propose` print on the log `flight seed` writes, and the facts from
// the log they send the model, for outcome 002's criterion 8. Each run replays the same replies. The requests' prompts
// and tool descriptions are left out: they are not what the commands give for the log.

import { join } from "node:path";

import { answer, retroReply, toolUse, type Reply } from "./fixtures/replies.ts";
import { jsonReply } from "./fixtures/propose.ts";
import { retroData } from "./retro-support.ts";
import { flightWith, showP, type ProposeRun } from "./propose-support.ts";
import { envFor, flight, show, tempDir, toolResultTexts } from "./support.ts";

// tide-alerts' delivery, its rules stop, the owner's answer to it, and two acceptances (as AC71's reply cites).
const TIDE_ALERTS = "32f85de98f85494e3c26466b645648de";
const RULES_STOP = "da640d83103eb43bedc8dd972aa6cdca";
const ALLOWED = "3db783e8a6f63e9271adb1a7a539c903";
const ACCEPTED = ["7176e8b04f2fbf046a94c29f897ecad3", "ca8f0134badedce13d5029c246066cdd"];

const RETRO: Reply = retroReply(
  [{ text: "Changes waited hours on the owner, some of them overnight.", cites: [RULES_STOP, ALLOWED, ...ACCEPTED] }],
  [{ text: "dark-mode passed its code review the first time.", cites: ["ca713d7399eb4a81576fb0013e7ca891"] }],
);

const PROPOSAL: Reply = jsonReply({
  kind: "proposal",
  title: "Tell the owner when a run stops for them",
  problem: "Stops waited for hours on the owner, who saw them only the next morning.",
  change: "Send a desktop notification when a run stops for the owner, naming the stop.",
  cites: [RULES_STOP, ...ACCEPTED],
});

export type Given = {
  readonly code: number;
  readonly stdout: string;
  /** The issue it opened: the arguments and the body `gh` got; none for ask and retro. */
  readonly issues: { readonly args: unknown; readonly body: string }[];
  /** What it told the model about the log: ask's tool results, or the retro's data. */
  readonly facts: unknown;
};

/** The proposal's footer names its prompt by a hash, which a change to the prompt's wording changes. */
const withoutPromptHash = (text: string): string => text.replace(/prompt `[0-9a-f]{12}`/g, "prompt `<hash>`");

const given = (run: ProposeRun, facts: unknown): Given => ({
  code: run.code,
  stdout: withoutPromptHash(run.stdout),
  issues: run.runs.map((r) => ({ args: r.args, body: withoutPromptHash(r.input) })),
  facts,
});

/** Seeds a log and runs the three commands on it, each with `--log`. */
export async function givenOnTheSeededLog(): Promise<Record<"ask" | "retro" | "propose", Given>> {
  const dir = tempDir();
  const env = envFor(join(dir, "home"), join(dir, "state"));
  const log = join(dir, "seeded.db");
  const seeded = await flight(["seed", log], { env });
  if (seeded.code !== 0) throw new Error(`flight seed failed\n${show(seeded)}`);
  const run = async (argv: string[], replies: Reply[]): Promise<ProposeRun> => {
    const done = await flightWith([...argv, "--log", log], { env, replies, answer: "y" });
    if (done.requests.length !== replies.length) throw new Error(`${argv[0]} sent ${String(done.requests.length)} request(s)\n${showP(done)}`);
    return done;
  };
  const ask = await run(
    ["ask", "Which delivery waited longest, and on what?"],
    [
      toolUse("list_deliveries", {}),
      toolUse("delivery_facts", {}),
      toolUse("read_delivery", { delivery: TIDE_ALERTS }),
      toolUse("find_events", { type: "orc.run.escalated.v1" }),
      answer("tide-alerts waited longest, on its rules stop.", [RULES_STOP, ALLOWED]),
    ],
  );
  const retro = await run(["retro"], [RETRO]);
  const propose = await run(["propose"], [RETRO, PROPOSAL]);
  return {
    // Each request repeats the results before it; the last one holds them all.
    ask: given(ask, toolResultTexts(ask.requests.slice(-1))),
    retro: given(retro, retroData(retro.requests[0]!).value),
    propose: given(propose, retroData(propose.requests[0]!).value),
  };
}
