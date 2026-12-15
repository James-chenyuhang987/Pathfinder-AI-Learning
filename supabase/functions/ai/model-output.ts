import { HttpError } from "../_shared/http.ts";

export const replySchema = {
  type: "object",
  additionalProperties: false,
  required: ["reply"],
  properties: {
    reply: {
      type: "string",
      description: "Only the final learner-facing reply, in one to three short sentences.",
    },
  },
};

// Some providers include a closing delimiter without an opening delimiter.
// Keep only the final answer following the last such block. Fail closed when
// the answer is missing or the provider stopped inside a block.
export function finalContent(value: unknown) {
  if (typeof value === "string") {
    const text = value.split(/<\/(?:think|analysis|reasoning)\s*>/i).at(-1)?.trim();
    if (text && !/<(?:think|analysis|reasoning)(?:\s|>)/i.test(text)) return text;
  }
  throw new HttpError(502, "The AI provider returned no complete answer.");
}

export function readReply(value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === 1 && "reply" in value) {
    const reply = finalContent(value.reply);
    if (reply.length <= 1800) return reply;
  }
  throw new HttpError(502, "The AI reply did not match the expected format.");
}
