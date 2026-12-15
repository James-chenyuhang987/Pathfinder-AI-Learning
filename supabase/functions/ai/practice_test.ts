import { HttpError } from "../_shared/http.ts";
import { checkHint, readPractice, readSource } from "./practice.ts";

function rejects(fn: () => unknown, status = 502) {
  try {
    fn();
  } catch (error) {
    if (error instanceof HttpError && error.status === status) return;
    throw error;
  }
  throw new Error("Invalid input was accepted");
}

const item = {
  question: "Which planet is largest?",
  solution: "Jupiter",
  distractor_1: "Mars",
  distractor_2: "Venus",
  explanation: "Jupiter is the largest planet in the solar system.",
};

Deno.test("source links are computed from literal quotes in normalized paragraphs", () => {
  const source = readSource("  一段用于测试的讲义。\n\n Jupiter  is the largest planet in the solar system.\r\n");
  const quote = "Jupiter is the largest planet";
  const { explanation: _unused, ...cited } = item;
  const [result] = readPractice({ item_1: { ...cited, quote } }, 1, source);
  if (result.explanation !== source[1]) throw new Error("Explanation must use only the original text");
  if (result.paragraph !== 2 || result.quote !== quote || result.choices[result.answer] !== "Jupiter") {
    throw new Error("Citation or shuffled answer mismatch");
  }
  for (const invalid of ["Jupiter is the biggest", "is", null, "solar system. 一段"]) {
    rejects(() => readPractice({ item_1: { ...cited, quote: invalid } }, 1, source));
  }
  for (const invalid of ["\n\t ", "x".repeat(12001), "abc\n".repeat(201), {}]) rejects(() => readSource(invalid), 400);
});

Deno.test("practice rejects original questions, repeated questions and broken choices", () => {
  rejects(() => readPractice({ item_1: item }, 1, [], "which planet is largest？"));
  rejects(() => readPractice({ item_1: item, item_2: item }, 2, []));
  for (const override of [{ distractor_1: "jupiter." }, { solution: "" }, { question: "" }, { extra: 1 }]) {
    rejects(() => readPractice({ item_1: { ...item, ...override } }, 1, []));
  }
});

Deno.test("the tutor asks one question then gives a different next step", () => {
  const first = checkHint("你会先算哪一位？", "");
  checkHint("从个位开始。", first);
  for (const reply of ["", "Look again", "First? Second?", "The answer is 10.", "答案是 10。", "8 + 2 = 10"]) {
    rejects(() => checkHint(reply, ""));
  }
  rejects(() => checkHint(first, first));
  rejects(() => checkHint("答案是 10。", first));
});
