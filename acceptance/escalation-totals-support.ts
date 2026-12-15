// Helpers for the escalation-totals acceptance tests (docs/specs/escalation-totals.md).

import assert from "node:assert/strict";

import type { Event } from "./fixtures/events.ts";
import { sha256Of, type RecordedRun } from "./recorded-support.ts";

/** One item of `escalation_kinds`, in the order of the spec's Approach. */
export type EscalationKind = { kind: string; escalations: number; ids: string[] };

/**
 * What the spec says `escalation_kinds` is for these events, which must be in the log's order: one item for each
 * kind of `orc.run.escalated.v1` in a delivery, with how many events of that kind there are and their ids, oldest
 * first; most escalations first, then by kind, A to Z.
 */
export function expectedKinds(events: readonly Event[]): EscalationKind[] {
  const byKind = new Map<string, string[]>();
  for (const e of events) {
    if (e.type !== "orc.run.escalated.v1" || e.delivery === null) continue;
    const kind = String(e.data.kind);
    byKind.set(kind, [...(byKind.get(kind) ?? []), e.id]);
  }
  return [...byKind]
    .map(([kind, ids]) => ({ kind, escalations: ids.length, ids }))
    .sort((a, b) => b.escalations - a.escalations || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
}

/** The `escalation_kinds` of a result; fails the test when the result has none. */
export function kindsOf(facts: unknown): EscalationKind[] {
  const kinds = (facts as { escalation_kinds?: unknown }).escalation_kinds;
  assert.ok(Array.isArray(kinds), `delivery_facts' result has no list escalation_kinds; its keys are ${Object.keys(facts as object).join(", ")}`);
  return kinds as EscalationKind[];
}

/** `value` with every key `promptHash` removed, at any depth. */
function withoutPromptHash(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutPromptHash);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => k !== "promptHash")
        .map(([k, v]) => [k, withoutPromptHash(v)]),
    );
  }
  return value;
}

/** One recorded run as AC110 compares it. */
export type ComparedRun = { call: string; requests: string[]; result: unknown };

/**
 * A recorded run as AC110 compares it: each request as the SHA-256 of its body, and the result as it is, except that
 * an `ask()` request's `system` text and an `ask()` result's `promptHash` are left out.
 */
export function compared(run: RecordedRun): ComparedRun {
  if (run.call !== "ask") return { call: run.call, requests: run.requests.map(sha256Of), result: run.result };
  return {
    call: run.call,
    requests: run.requests.map((body) => {
      const { system: _system, ...rest } = body as Record<string, unknown>;
      return sha256Of(rest);
    }),
    result: withoutPromptHash(run.result),
  };
}
