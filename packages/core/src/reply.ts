// The model's final reply: the text of its last message, a JSON object parsed with a schema.
// A reply that does not fit is rejected, never repaired.

import * as z from "zod";

export const Reply = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("answer"),
    text: z.string().min(1),
    cites: z.array(z.string()),
  }),
  z.strictObject({
    kind: z.literal("not_enough_data"),
    needs: z.string().min(1),
  }),
]);

export type Reply = z.infer<typeof Reply>;

/**
 * The reply's form as the API's structured outputs take it, sent with every question so the final text is one
 * JSON object rather than prose or a code fence around it, which the prompt alone did not ensure after a run of
 * tool calls. It is one object with only `kind` required, since a schema of a union at the top and string lengths are not
 * what structured outputs promise to support; `Reply` still checks the rest: which fields go with which kind,
 * and that none is empty.
 */
export const REPLY_JSON_SCHEMA: Readonly<Record<string, unknown>> = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["answer", "not_enough_data"] },
    text: {
      type: "string",
      description: 'The answer, in plain English; only with kind "answer".',
    },
    cites: {
      type: "array",
      items: { type: "string" },
      description:
        'The event ids and delivery ids the answer rests on; only with kind "answer".',
    },
    needs: {
      type: "string",
      description:
        'What data the log would need to hold to answer; only with kind "not_enough_data".',
    },
  },
  required: ["kind"],
  additionalProperties: false,
};

/** The reply in `text`, or null when it is not JSON of the reply's schema. */
export function parseReply(text: string): Reply | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = Reply.safeParse(value);
  return parsed.success ? parsed.data : null;
}
