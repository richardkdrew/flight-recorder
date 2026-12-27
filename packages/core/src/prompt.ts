// The prompt a command runs on, by the log's catalogue (ADR 0013), and its hash, which every model call records
// (AGENT-APPS.md section 4).

import type { Catalogue } from "./catalogue.ts";

/**
 * The instructions for a log read with `catalogue`: `orc`, or `factory`, which the runtime passes as its dep `name`.
 * Leaving that one out for the factory's log is a bug in the caller.
 */
export function promptFor(
  catalogue: Catalogue,
  orc: string,
  factory: string | undefined,
  name: string,
): string {
  if (catalogue.kind === "orc") return orc;
  if (factory === undefined) {
    throw new Error(`the log is the factory's, and no ${name} was given`);
  }
  return factory;
}

/** SHA-256 of `text`, in hex. */
export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
