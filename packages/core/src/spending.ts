// What a run may spend (AGENT-APPS.md section 6, ADR 0012): the runtime's spending ledger, which the core asks before
// each model call and tells each call's cost after it, and the prices that cost is worked out from. The ledger, the
// day and the cap are the runtime's; the CLI passes none.

/** The runtime's spending ledger. */
export interface Spending {
  /** Resolves false once today's budget is spent; asked before each request. */
  allow(): Promise<boolean>;
  /** Told each reply's cost in US dollars, once, before the next allow(). */
  spend(usd: number): Promise<void>;
}

/** A reply's token counts, as the model provider reports them. */
export interface Usage {
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_creation_input_tokens?: number | null | undefined;
  readonly cache_read_input_tokens?: number | null | undefined;
}

/** One model's prices, in US dollars per million tokens. */
export interface Price {
  readonly input: number;
  /** A five-minute cache write. */
  readonly cacheWrite: number;
  readonly cacheRead: number;
  readonly output: number;
}

/**
 * The models the core can be capped for, at Anthropic's published prices, beside the model's name (ADR 0012).
 * A request whose input passes LONG_CONTEXT_TOKENS pays LONG_CONTEXT_FACTOR times each price.
 */
export const PRICES: Readonly<Record<string, Price>> = {
  "claude-haiku-5-5": {
    input: 0.1,
    cacheWrite: 0.125,
    cacheRead: 0.01,
    output: 0.5,
  },
};

/** Input tokens, cache writes and reads counted together, above which every price is LONG_CONTEXT_FACTOR times. */
export const LONG_CONTEXT_TOKENS = 100_000;
export const LONG_CONTEXT_FACTOR = 5;

/** The price of `model`, or an error naming it when the core has none. */
function priceOf(model: string): Price {
  const price = Object.hasOwn(PRICES, model) ? PRICES[model] : undefined;
  if (price === undefined) {
    throw new Error(
      `the core has no price for the model ${model}, so its spending cannot be capped`,
    );
  }
  return price;
}

/** Throws, naming the model, when spending is capped and the core cannot price `model`: called before any request. */
export function assertPriced(
  model: string,
  spending: Spending | undefined,
): void {
  if (spending !== undefined) priceOf(model);
}

/** What one reply of `model` cost, in US dollars; throws, naming the model, for a model the core does not price. */
export function costUsd(model: string, usage: Usage): number {
  const price = priceOf(model);
  const cacheWrites = usage.cache_creation_input_tokens ?? 0;
  const cacheReads = usage.cache_read_input_tokens ?? 0;
  const base =
    (usage.input_tokens * price.input +
      cacheWrites * price.cacheWrite +
      cacheReads * price.cacheRead +
      usage.output_tokens * price.output) /
    1_000_000;
  const input = usage.input_tokens + cacheWrites + cacheReads;
  return input <= LONG_CONTEXT_TOKENS ? base : base * LONG_CONTEXT_FACTOR;
}
