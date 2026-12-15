import { compareAnswer, gradeAnswers, learningPace, lessonSchema, questionSet, renderLesson } from "./lesson.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

Deno.test("the next lesson follows the overall score shown in the report", () => {
  const mixed = { basic_accuracy: 80, overall_accuracy: 53 };
  const high = { basic_accuracy: 90, overall_accuracy: 93 };
  assert(learningPace([]) === "normal", "A new plan should not accelerate");
  assert(learningPace([mixed, high]) === "consolidate", "A low total requires consolidation");
  assert(learningPace([high]) === "normal", "One high score is insufficient");
  assert(learningPace([high, { basic_accuracy: 100, overall_accuracy: 67 }]) === "normal", "High basic scores alone are insufficient");
  assert(learningPace([high, { basic_accuracy: 90 }]) === "accelerate", "Legacy lessons should use basic accuracy");
});

function rejects(fn: () => unknown) {
  try { fn(); } catch { return; }
  throw new Error("Malformed model output must be rejected.");
}

for (const review of [true, false]) {
  const lesson = Object.fromEntries(lessonSchema(review).required.map((key) => [key, key + " question?"]));
  const content = renderLesson(lesson, 1, review);
  const questions = questionSet(content, Array(10).fill("learner"), Array(review ? 0 : 5).fill("advanced learner"));
  const marks = {
    ...Object.fromEntries(questions.map((q) => [q.id, {
      solution: "model answer", correct: q.number !== 2, explanation: "Reason", topic: "Addition",
    }])),
    next: "More practice",
  };

  Deno.test("lesson preserves each numbered prompt, review = " + review, () => {
    assert(questions.length === (review ? 10 : 15), "Wrong question count");
    assert(questions.every((q) => q.text === lesson[q.id]), "Question mismatch");
    assert(!review || !content.includes("AS/Advanced:"), "Review-only lesson has an advanced section");
    rejects(() => renderLesson({ ...lesson, basic_1: " " }, 1, review));
    rejects(() => renderLesson({ ...lesson, basic_11: "extra" }, 1, review));
    rejects(() => questionSet(content.replace("2. basic_2", "1. basic_2"), Array(10).fill("a"), Array(review ? 0 : 5).fill("a")));
  });

  Deno.test("grading derives totals and original error details, review = " + review, () => {
    const grading = gradeAnswers(marks, questions);
    assert(grading.basic_correct === 9, "Wrong basic count");
    assert(grading.advanced_correct === (review ? 0 : 4), "Wrong advanced count");
    assert(grading.new_errors.length === (review ? 1 : 2), "Wrong error count");
    assert(grading.new_errors[0].user_answer === "learner", "Lost user's answer");
    assert(grading.new_errors[0].original_question === "basic_2 question?", "Wrong error prompt");
    rejects(() => gradeAnswers({ ...marks, basic_2: null }, questions));
    rejects(() => gradeAnswers({ ...marks, next: "" }, questions));
    rejects(() => gradeAnswers({ ...marks, new_errors: [] }, questions));
  });
}

Deno.test("numeric decisions use exact values even if the model flag contradicts its solution", () => {
  for (const [first, second] of [["0", "-0.000"], ["+.50", "0.5"], ["００６", "6"], ["−02", "-2"], ["18.", "18.00"]]) {
    assert(compareAnswer(first, second, false), "Equivalent decimal marked wrong");
  }
  for (const [first, second] of [["0", "6"], ["-1.5", "1.5"], ["9007199254740993", "9007199254740992"]]) {
    assert(!compareAnswer(first, second, true), "Different numerical values marked correct");
  }
  assert(compareAnswer("1/2", "0.5", true), "Fraction overridden");
  assert(!compareAnswer("3 m", "3 cm", false), "Units ignored");
});

Deno.test("score, report, and error entries use the same verified decision", () => {
  const questions = Array.from({ length: 10 }, (_, i) => ({
    id: "basic_" + (i + 1), type: "basic" as const, number: i + 1, text: i + " + 1", answer: i === 1 ? "2.00" : "0",
  }));
  const response = Object.fromEntries(questions.map((q) => [q.id, {
    correct: true, solution: String(q.number), topic: "Addition", explanation: "Count one more",
  }]));
  const grading = gradeAnswers({ ...response, next: "Review sums" }, questions);
  assert(grading.basic_correct === 1 && grading.new_errors.length === 9, "Contradiction affected score");
  assert(grading.grading_report.includes("1/10 correct") && grading.grading_report.includes("2. ✓"), "Report disagrees with score");
  assert(grading.new_errors[0].correct_answer === "1", "Wrong reference answer");
});
