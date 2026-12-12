// Replies and logs for the live-questions acceptance tests (docs/specs/live-questions.md).

import { D1, E1, MISSING_ID } from "./events.ts";
import { GOOD, RETRO_REPLY, proposalReply } from "./propose.ts";
import { answer, retroAnswer, toolUse, type Reply } from "./replies.ts";
import { DETAIL, DETAIL_EVENTS, RANGE, ev, onlyDeliveries } from "./retro.ts";

export { DETAIL_EVENTS, RETRO_REPLY };
export { EVENTS } from "./events.ts";

/** A question's replies: `tools` replies that each call read_delivery, then an answer citing what it returned. */
export function toolsThenAnswer(tools: number, text = "LIVE-ANSWER: add-cart took longest."): Reply[] {
  const replies: Reply[] = [];
  for (let i = 0; i < tools; i++) replies.push(toolUse("read_delivery", { delivery: D1 }));
  replies.push(answer(text, [E1, D1]));
  return replies;
}

/** A retro reply on the detail log withheld by the citation check: it cites an id in no event. */
export const WITHHELD_RETRO: Reply = retroAnswer(
  [{ text: "LIVE-WITHHELD: rests on an id in no event", cites: [ev("x", "s1"), ev("y", "s1"), MISSING_ID] }],
  [{ text: "LIVE-WELL: small-fix went through first time", cites: [DETAIL.w.id] }],
);

/** The proposal's reply that passes every check after RETRO_REPLY on the detail log. */
export const GOOD_PROPOSAL: Reply = proposalReply(GOOD);

/** A log with a single accepted change, so a retro makes no request. */
export const ONE_CHANGE_EVENTS = onlyDeliveries(RANGE.first);

/** Usages whose cost on claude-haiku-5-5 is known (docs/specs/live-questions.md, AC92). */
export const USAGES = {
  /** 1,000 input and 200 output tokens: 0.0002. */
  small: { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  /** The three input counts sum to exactly 100,000, so the base prices hold: (6000 + 3750 + 100 + 250) / 1e6. */
  atTheLine: { input_tokens: 60_000, output_tokens: 500, cache_creation_input_tokens: 30_000, cache_read_input_tokens: 10_000 },
  /** The three input counts sum to 100,001, so every price is five times: 5 x (9000 + 1250 + 0.01 + 500) / 1e6. */
  pastTheLine: { input_tokens: 90_000, output_tokens: 1000, cache_creation_input_tokens: 10_000, cache_read_input_tokens: 1 },
  /** Only cache reads and output. */
  cached: { input_tokens: 0, output_tokens: 3000, cache_creation_input_tokens: 0, cache_read_input_tokens: 50_000 },
} as const;

/** The cost AC92 gives, worked out here from its prices: input 0.10, cache write 0.125, cache read 0.01, output 0.50. */
export function expectedCost(u: {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens: number;
  cache_read_input_tokens: number;
}): number {
  const base = (u.input_tokens * 0.1 + u.cache_creation_input_tokens * 0.125 + u.cache_read_input_tokens * 0.01 + u.output_tokens * 0.5) / 1_000_000;
  const input = u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens;
  return input <= 100_000 ? base : base * 5;
}

/** True when two amounts in US dollars agree to within a billionth of a cent. */
export function sameUsd(a: unknown, b: number): boolean {
  return typeof a === "number" && Math.abs(a - b) <= 1e-11;
}
