// The model provider, wired into the core: the Anthropic SDK's tool runner (ADR 0001, ADR 0003).

import Anthropic from "@anthropic-ai/sdk";
import { loadCredentials } from "@anthropic-ai/sdk/core/credentials";

import type { ModelRunner, Result } from "@flight/core";

const API_URL = "https://api.anthropic.com";
/** Retries for failures a retry can fix, with the SDK's backoff, inside the question's timeout. */
const RETRIES = 2;

/**
 * A tool runner on Anthropic's API; `fetch` is the network, or a replay in tests.
 *
 * With `apiKey`, the client uses the key and reads no sign-in. With no key, it is built with no credential, and the
 * SDK finds the Anthropic CLI's sign-in (`ant auth login`) on its own; check `hasSignIn()` first.
 */
export function anthropicRunner(
  apiKey: string | undefined,
  fetch: typeof globalThis.fetch,
): ModelRunner {
  // Every other option the SDK would read from the environment is given here, so only config.ts reads the key.
  // `null` keeps ANTHROPIC_API_KEY and ANTHROPIC_AUTH_TOKEN unread; the pinned baseURL keeps a profile's own unused.
  const credential =
    apiKey === undefined ? { apiKey: null, authToken: null } : { apiKey };
  const client = new Anthropic({
    ...credential,
    baseURL: API_URL,
    fetch,
    maxRetries: RETRIES,
    logLevel: "warn",
  });
  return (request, signal) =>
    client.beta.messages.toolRunner(
      {
        ...request,
        messages: [...request.messages],
        tools: [...request.tools],
        // The full history goes with every call, so the provider keeps no conversation between calls.
        thread: false,
      },
      { signal },
    );
}

/**
 * Whether the Anthropic CLI's sign-in is there for the active profile: the SDK's own lookup, under
 * `$ANTHROPIC_CONFIG_DIR` or `~/.config/anthropic`. An error is the reason the sign-in could not be read.
 */
export async function hasSignIn(
  load: () => Promise<unknown> = loadCredentials,
): Promise<Result<boolean, string>> {
  try {
    return { ok: true, value: (await load()) !== null };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
