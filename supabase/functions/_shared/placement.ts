// Version 1 of the addition bank. Stored selections are option indices, so
// preserve these items and their order when adding a new bank.
function problem(a: number, b: number, choices: number[]) {
  const tens = (a - a % 10) + (b - b % 10);
  const ones = a % 10 + b % 10;
  return {
    prompt: a + " + " + b + " = ?",
    choices: choices.map(String),
    answer: choices.indexOf(a + b),
    explanation: a + " + " + b + " = " + tens + " + " + ones + " = " + (a + b),
  };
}

export const additionSkills = [
  {
    key: "place",
    initial: [problem(30, 6, [63, 36, 9]), problem(9, 50, [95, 14, 59])],
    retest: [
      [problem(20, 8, [28, 82, 10]), problem(7, 60, [13, 67, 76])],
      [problem(70, 4, [47, 11, 74]), problem(5, 80, [85, 58, 13])],
    ],
  },
  {
    key: "simple",
    initial: [problem(24, 13, [37, 27, 47]), problem(41, 26, [57, 67, 77])],
    retest: [
      [problem(32, 16, [38, 58, 48]), problem(54, 25, [79, 69, 89])],
      [problem(13, 45, [48, 58, 68]), problem(35, 23, [68, 48, 58])],
    ],
  },
  {
    key: "carry",
    initial: [problem(28, 17, [35, 55, 45]), problem(46, 38, [84, 74, 94])],
    retest: [
      [problem(37, 25, [52, 62, 72]), problem(56, 28, [74, 94, 84])],
      [problem(39, 14, [53, 43, 63]), problem(27, 36, [73, 63, 53])],
    ],
  },
];

export const placementQuestions = additionSkills.flatMap((skill) => skill.initial);

export function supportsPlacement(name: unknown) {
  if (typeof name !== "string") return false;
  const program = name.normalize("NFKC").toLowerCase().trim();
  return (/(?:加法|加减法|相加|\baddition\b|\badding\b)/.test(program) &&
    /(?:百以?内|两位数|二位数|\b100\b|100以?内|hundred|two[ -]digit)/.test(program));
}

const starts = {
  foundation: { instruction: "Start with tens and ones and adding a single digit to a multiple of ten.", questions: ["40 + 2", "3 + 70", "60 + 5"] },
  standard: { instruction: "Start with two-digit sums without regrouping. Then work toward carrying.", questions: ["21 + 35", "34 + 14", "62 + 17"] },
  challenge: { instruction: "Start with two-digit addition with regrouping. Keep the sums within 100.", questions: ["38 + 29", "47 + 26", "58 + 37"] },
};

export function placementResult(answers: unknown) {
  if (!Array.isArray(answers) || answers.length !== placementQuestions.length ||
    !placementQuestions.every((q, i) => Number.isInteger(answers[i]) && answers[i] >= 0 && answers[i] < q.choices.length)) return null;
  const score = placementQuestions.filter((q, i) => answers[i] === q.answer).length;
  const level = score <= 2 ? "foundation" : score <= 4 ? "standard" : "challenge";
  return {
    score, level,
    instruction: "Addition within 100 placement: " + score + "/6. " + starts[level].instruction,
    questions: starts[level].questions.map((expression) => expression + " = ?"),
  };
}

export function planPlacement(plan: { program_name?: unknown; placement_answers?: unknown }) {
  return supportsPlacement(plan.program_name) ? placementResult(plan.placement_answers) : null;
}

export function skillProgress(index: number, answers: number[], retests: { form: number; answers: number[] }[]) {
  const skill = additionSkills[index];
  const initial = answers.slice(index * 2, index * 2 + 2);
  const latest = retests[0];
  if (latest && skill.retest[latest.form].every((q, i) => q.answer === latest.answers[i])) return "passed";
  if (latest || skill.initial.some((q, i) => q.answer === initial[i])) return "practicing";
  return "pending";
}
