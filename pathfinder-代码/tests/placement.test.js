import { describe, expect, it } from "vitest";
import { additionSkills, placementQuestions, placementResult, planPlacement, skillProgress, supportsPlacement } from "../src/lib/placement";

const correct = placementQuestions.map((q) => q.answer);
const miss = (value) => (value + 1) % 3;

describe("addition placement", () => {
  it("keeps the six items and both retest forms consistent with the arithmetic", () => {
    const questions = additionSkills.flatMap((skill) => [...skill.initial, ...skill.retest.flat()]);
    expect(questions).toHaveLength(18);
    expect(new Set(questions.map((q) => q.prompt)).size).toBe(18);
    for (const q of questions) {
      const [a, b] = q.prompt.match(/\d+/g).map(Number);
      expect(q.choices[q.answer]).toBe(String(a + b));
      expect(new Set(q.choices).size).toBe(3);
      expect(a + b).toBeLessThanOrEqual(100);
    }
  });

  it.each(["百以内加法", "100以内的加法练习", "两位数加法", "Addition within 100", "Two-digit addition"])("recognizes %s", (program) => {
    expect(supportsPlacement(program)).toBe(true);
  });

  it("does not change a skipped, incomplete or unrelated plan", () => {
    for (const value of [undefined, null, [], [0], Array(6).fill(null), Array(6).fill(3), Array(6).fill(0.5)]) {
      expect(placementResult(value)).toBeNull();
    }
    for (const program_name of ["Biology 100", "学英语", "Addition up to 20", "Reading three-digit numbers"]) {
      expect(planPlacement({ program_name, placement_answers: correct })).toBeNull();
    }
  });

  it.each([
    [0, "foundation", "40 + 2 = ?"], [2, "foundation", "40 + 2 = ?"],
    [3, "standard", "21 + 35 = ?"], [4, "standard", "21 + 35 = ?"],
    [5, "challenge", "38 + 29 = ?"], [6, "challenge", "38 + 29 = ?"],
  ])("sets the first tasks for a score of %i", (score, level, first) => {
    const answers = correct.map((v, i) => i < score ? v : miss(v));
    const result = planPlacement({ placement_answers: answers, program_name: "百以内加法" });
    expect(result.score).toBe(score);
    expect(result.level).toBe(level);
    expect(result.questions[0]).toBe(first);
  });

  it("requires a successful latest retest, never the initial score alone", () => {
    expect(skillProgress(0, correct.map(miss), [])).toBe("pending");
    expect(skillProgress(0, correct, [])).toBe("practicing");
    const pass = { form: 0, answers: [0, 1] };
    const partial = { form: 1, answers: [2, 2] };
    expect(skillProgress(0, correct, [pass])).toBe("passed");
    expect(skillProgress(0, correct, [partial, pass])).toBe("practicing");
  });
});
