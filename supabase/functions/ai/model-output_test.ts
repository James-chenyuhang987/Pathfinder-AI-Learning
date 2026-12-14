import { finalContent, readReply } from "./model-output.ts";
import { HttpError } from "../_shared/http.ts";

function rejects(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    if (error instanceof HttpError && error.status === 502) return;
    throw error;
  }
  throw new Error("Invalid provider output was accepted");
}

Deno.test("provider delimiters cannot become a learner-facing message", () => {
  for (const input of ["  Hello  ", "<think>draft</think> Hello", "draft</THINK> Hello", "<analysis>draft</analysis> Hello", "x</think>y</reasoning>Hello"]) {
    if (finalContent(input) !== "Hello") throw new Error("Unexpected message");
  }
  for (const invalid of [null, 12, " ", "draft</think>", "<think>unfinished", "answer<analysis>unfinished"]) {
    rejects(() => finalContent(invalid));
  }
});

Deno.test("a chat or forum reply must have one nonempty, bounded, final field", () => {
  if (readReply({ reply: "  你好  " }) !== "你好") throw new Error("Unexpected message");
  for (const invalid of [null, [], { text: "hi" }, { reply: "hi", extra: "" }, { reply: " " }, { reply: "a".repeat(1801) }]) {
    rejects(() => readReply(invalid));
  }
});
