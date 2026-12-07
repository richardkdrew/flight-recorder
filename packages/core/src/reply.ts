// The model's final reply: the input of its call to the `answer` tool, or else the text of its last message as a
// JSON object, parsed with a schema. A reply that does not fit is rejected, never repaired.

import * as z from "zod";

import type { RunnableTool } from "./model.ts";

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
 * The reply's form as a JSON schema: the input schema of the `answer` tool, which the model calls to give its
 * final reply. It is one object with only `kind` required, since a tool's input schema is an object at the top;
 * `Reply` still checks the rest: which fields go with which kind, and that none is empty.
 */
export const REPLY_JSON_SCHEMA: {
  readonly type: "object";
  readonly [key: string]: unknown;
} = {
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

/** The name of the tool whose call is the final reply. */
export const ANSWER_TOOL = "answer";

/**
 * The `answer` tool: its input is the final reply, and its call ends the question. `ask()` takes the call as the
 * reply as soon as it comes and leaves the tool loop, so the runner never runs it; were it run, it would only say
 * the reply was received. Its input is checked by `ask()` with `Reply`, never by the runner, so a reply in the wrong
 * form is rejected as one rather than sent back to the model.
 */
export const answerTool: RunnableTool = {
  type: "custom",
  name: ANSWER_TOOL,
  description:
    'Gives your final reply and ends the question; call it once, alone, when you are done with the other tools. Its input is the reply: {"kind": "answer", "text": ..., "cites": [...]} or {"kind": "not_enough_data", "needs": ...}.',
  input_schema: REPLY_JSON_SCHEMA,
  parse: (input) => input,
  run: () => Promise.resolve("received"),
};

/** The reply in `value`, or null when it does not fit the reply's schema. */
export function checkReply(value: unknown): Reply | null {
  const parsed = Reply.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** The reply in `text`, or null when it is not JSON of the reply's schema. */
export function parseReply(text: string): Reply | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  return checkReply(value);
}
