import { HttpError } from "../_shared/http.ts";

type Json = Record<string, unknown>;
type Group = "basic" | "advanced";
type Question = { id: string; type: Group; number: number; text: string; answer: string };

type Result = { overall_accuracy?: number | null; basic_accuracy?: number | null };

// The report and the next lesson must use the same score and thresholds.
export function learningPace(recent: Result[]) {
  const scores = recent.slice(0, 2).map((row) => row.overall_accuracy ?? row.basic_accuracy);
  if (scores[0] != null && scores[0] < 60) return "consolidate";
  if (scores.length === 2 && scores.every((score) => score != null && score >= 90)) return "accelerate";
  return "normal";
}

function objectSchema(properties: Json) {
  return { type: "object", additionalProperties: false, required: Object.keys(properties), properties };
}

function object(value: unknown, keys: string[]): Json {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) {
    throw new HttpError(502, "The AI response has missing or unexpected fields.");
  }
  return value as Json;
}

function text(value: unknown, limit = 2000) {
  if (typeof value !== "string" || !value.trim() || value.length > limit) {
    throw new HttpError(502, "The AI response contains an invalid or empty field.");
  }
  return value.trim();
}

const stringSchema = { type: "string" };
function numbers(count: number) {
  return Array.from({ length: count }, (_, index) => index + 1);
}

export function lessonSchema(reviewOnly: boolean) {
  const ids = [
    "review", "explanation",
    ...numbers(10).map((i) => "basic_" + i),
    ...(reviewOnly ? [] : numbers(5).map((i) => "advanced_" + i)),
    "next",
  ];
  return objectSchema(Object.fromEntries(ids.map((id) => [id, stringSchema])));
}

// Headings and numbering are part of the persisted format. Generate them here
// so model formatting and language choices cannot shift the answer positions.
export function renderLesson(result: unknown, day: number, reviewOnly: boolean) {
  const lesson = object(result, lessonSchema(reviewOnly).required);
  const questions = (group: Group, count: number) => numbers(count).map((number) => {
    const question = text(lesson[group + "_" + number])
      .replace(/^\s*(?:Q\s*)?\d{1,2}[.)]\s+/i, "")
      .replace(/\s*\n\s*/g, " ").trim();
    return number + ". " + text(question);
  }).join("\n");
  const basic = questions("basic", 10);
  const template = "DR/Basic: " + numbers(10).map((i) => i + "___").join(" ");
  const review = text(lesson.review, 6000);
  const explanation = text(lesson.explanation, 12000);
  const next = text(lesson.next);
  return (reviewOnly ? [
    "# Day " + day + " • Review",
    "## 1. Day Positioning", review,
    "## 2. Quick Review of Key Points", explanation,
    "## 3. Lightweight Insulated Practice Questions", basic,
    "### Answer Submission", template,
    "## 4. Flexible Adjustment Rules", next,
  ] : [
    "# Day " + day + " Learning Check-in",
    "## 1. 5-Minute Review of Previous Knowledge Points", review,
    "## 2. Today's Knowledge Point Explanation", explanation,
    "## 3. Today's Practice Questions",
    "### Group 1: Basic Minimum Questions", basic,
    "### Group 2: Advanced Sprint Questions", questions("advanced", 5),
    "## 4. Answer Submission Format", template,
    "AS/Advanced: 1___ 2___ 3___ 4___ 5___",
    "## 5. Preview of Tomorrow", next,
  ]).join("\n\n");
}

export function questionSet(content: string, basic: string[], advanced: string[]): Question[] {
  const reviewOnly = !advanced.length;
  function group(type: Group, answers: string[], from: string, to: string) {
    const start = content.indexOf(from);
    const end = content.indexOf(to, start + from.length);
    if (start < 0 || end < 0) throw new HttpError(422, "The lesson is missing a question section.");
    const section = content.slice(start + from.length, end).replace(/\n\s*#{1,6}[^\n]*$/, "");
    const matches = [...section.matchAll(/^\s*(?:[-*]\s*)?(?:\*\*)?(\d{1,2})[.)](?:\*\*)?\s+/gm)];
    if (matches.length !== answers.length) throw new HttpError(422, "The lesson does not match the answer count.");
    return answers.map((answer, index) => {
      const number = index + 1;
      const position = matches.findIndex((match) => Number(match[1]) === number);
      if (position === -1) throw new HttpError(422, "The lesson has an invalid question number.");
      const marker = matches[position];
      const prompt = section.slice(marker.index! + marker[0].length, matches[position + 1]?.index).trim();
      if (!prompt) throw new HttpError(422, "The lesson contains an empty question.");
      return { id: type + "_" + number, type, number, text: prompt, answer };
    });
  }
  return reviewOnly
    ? group("basic", basic, "Lightweight Insulated Practice Questions", "Answer Submission")
    : [
      ...group("basic", basic, "Basic Minimum Questions", "Advanced Sprint Questions"),
      ...group("advanced", advanced, "Advanced Sprint Questions", "Answer Submission Format"),
    ];
}

const evaluationSchema = objectSchema({
  solution: { type: "string", description: "The reference answer. Use just a number when the answer is numeric." },
  explanation: stringSchema,
  topic: stringSchema,
  correct: { type: "boolean", description: "True only if the learner's actual submission matches the reference answer." },
});

export function gradingSchema(questions: Question[]) {
  return objectSchema({
    ...Object.fromEntries(questions.map((q) => [q.id, evaluationSchema])),
    next: stringSchema,
  });
}

// Compare complete decimal literals exactly. Never convert to floating point,
// evaluate input as code, or infer equivalence for units or free text.
function decimalLiteral(value: string) {
  const normalized = value.trim().replace(/[０-９]/g, (digit) => String(digit.charCodeAt(0) - 0xff10)).replace(/^−/, "-");
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const [integer, fraction = ""] = normalized.replace(/^[+-]/, "").split(".");
  const whole = integer.replace(/^0+/, "") || "0";
  const decimals = fraction.replace(/0+$/, "");
  const sign = normalized.startsWith("-") && (whole !== "0" || decimals) ? "-" : "";
  return sign + whole + (decimals ? "." + decimals : "");
}

export function compareAnswer(answer: string, solution: string, modelDecision: boolean) {
  const expected = decimalLiteral(solution);
  const actual = decimalLiteral(answer);
  if (expected !== null && actual !== null) return expected === actual;
  return modelDecision;
}

// Compute totals and error-book rows from a single decision per question.
// The original question and submitted answer always come from the record.
export function gradeAnswers(result: unknown, questions: Question[], weakTopics: string[] = []) {
  const evaluation = object(result, gradingSchema(questions).required);
  const errors = [];
  const lines = [];
  let basic = 0;
  let advanced = 0;
  const topics = new Map<string, number>();
  for (const topic of weakTopics) topics.set(topic, (topics.get(topic) || 0) + 1);
  for (const question of questions) {
    const mark = object(evaluation[question.id], evaluationSchema.required);
    if (typeof mark.correct !== "boolean") throw new HttpError(502, "An answer is missing a grading decision.");
    const solution = text(mark.solution);
    const explanation = text(mark.explanation);
    const topic = text(mark.topic, 300);
    const correct = compareAnswer(question.answer, solution, mark.correct);
    if (correct) {
      if (question.type === "basic") basic++;
      else advanced++;
    } else {
      topics.set(topic, (topics.get(topic) || 0) + 1);
      errors.push({
        original_question: question.text, question_condensed: question.text.slice(0, 240),
        user_answer: question.answer, correct_answer: solution, error_reason: explanation,
        core_test_point: topic, question_type: question.type,
      });
    }
    if (question.number === 1) lines.push(question.type === "basic" ? "### Basic" : "### Advanced");
    lines.push(`**${question.number}. ${correct ? "✓" : "✗"}** ${solution} — ${explanation}`);
  }
  const summary = [`**${basic + advanced}/${questions.length} correct** · ${errors.length} to review`];
  if (topics.size) {
    const focus = [...topics].sort((a, b) => b[1] - a[1]).slice(0, 3);
    summary.push("Review topics · " + focus.map(([topic]) => topic).join(", "));
  }
  return {
    basic_correct: basic, advanced_correct: advanced, new_errors: errors,
    grading_report: [...summary, ...lines, "### Next lesson", text(evaluation.next)].join("\n\n"),
  };
}
