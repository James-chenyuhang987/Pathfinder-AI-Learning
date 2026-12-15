import { JSDOM } from "jsdom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  clearSetupDraft, getSetupDraft, saveSetupDraft,
  getLearningPlanGeneration, startLearningPlanGeneration, resumeLearningPlanGeneration,
} from "../src/lib/learning-plan-generation";

const api = vi.hoisted(() => ({
  entities: {
    LearningPlan: { filter: vi.fn(), create: vi.fn(), update: vi.fn() },
    CheckInRecord: { filter: vi.fn() },
  },
  auth: { me: vi.fn() },
  integrations: { Core: { InvokeLLM: vi.fn() } },
  operations: { createCheckIn: vi.fn(), activateLearningPlan: vi.fn() },
}));
vi.mock("@/api/base44Client", () => ({ base44: api }));

const form = {
  program_name: "Geometry", current_foundation: "Lines", total_duration: "1 week",
  start_date: "2026-01-01", minimum_goal: "Triangles", sprint_goal: "Proofs", daily_available_minutes: 30,
};
const audit = JSON.stringify({
  audit_passed: true, corrected_plan: "Day 1 - Angles", day_1_themes: ["Angles"], issues: [], risk_flags: [],
});

let storage;
beforeEach(() => {
  vi.resetAllMocks();
  storage = new JSDOM("", { url: "https://pathfinder.example.test" }).window;
  vi.stubGlobal("localStorage", storage.localStorage);
  vi.stubGlobal("sessionStorage", storage.sessionStorage);
  api.entities.LearningPlan.filter.mockResolvedValue([]);
  api.entities.CheckInRecord.filter.mockResolvedValue([]);
  api.entities.LearningPlan.create.mockImplementation(async (data) => data);
  api.operations.createCheckIn.mockResolvedValue({ record: { id: "lesson", content: "A triangle" } });
  api.operations.activateLearningPlan.mockImplementation(async (id) => ({ id, status: "active" }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  storage.close();
});

it("restores an edit immediately, merges a separate field and clears only that account's draft", async () => {
  const id = crypto.randomUUID();
  const other = crypto.randomUUID();
  await saveSetupDraft(id, { form, step: 1 });
  await saveSetupDraft(other, { form: { ...form, program_name: "Drawing" }, step: 1 });
  const saves = [];
  vi.stubGlobal("navigator", { locks: { request: (_key, run) => new Promise((resolve) => saves.push(() => resolve(run()))) } });
  const pending = saveSetupDraft(id, { form: { ...form, current_foundation: "Circles" }, step: 2, changedFields: ["current_foundation"] });
  expect(getSetupDraft(id).form.current_foundation).toBe("Circles");
  expect(getSetupDraft(id, false).form.current_foundation).toBe("Lines");
  saves.shift()();
  await pending;
  const separate = saveSetupDraft(id, { form: { ...form, minimum_goal: "Angles" }, changedFields: ["minimum_goal"], stepChanged: false });
  saves.shift()();
  await separate;
  expect(getSetupDraft(id)).toMatchObject({ step: 2, form: { minimum_goal: "Angles", current_foundation: "Circles" } });
  const clearing = clearSetupDraft(id);
  saves.shift()();
  await clearing;
  expect(getSetupDraft(id)).toBeNull();
  expect(getSetupDraft(other).form.program_name).toBe("Drawing");
});

it("resumes after an account change, reusing audited work without creating a plan for the second user", async () => {
  const id = crypto.randomUUID();
  const other = crypto.randomUUID();
  const invoke = api.integrations.Core.InvokeLLM;
  invoke.mockResolvedValueOnce({ roadmap: "outline" }).mockResolvedValueOnce(audit);
  api.auth.me.mockResolvedValueOnce({ id: other }).mockResolvedValueOnce({ id });
  const pending = startLearningPlanGeneration(id, form);
  expect(startLearningPlanGeneration(id, form)).toBe(pending);
  await pending;
  expect(getLearningPlanGeneration(id).status).toBe("failed");
  expect(getLearningPlanGeneration(other).status).toBe("idle");
  expect(api.entities.LearningPlan.create).not.toHaveBeenCalled();
  const originalPlan = getLearningPlanGeneration(id).planId;
  await resumeLearningPlanGeneration(id);
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke.mock.calls.map((call) => call[1])).toEqual([id, id]);
  expect(api.entities.LearningPlan.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: originalPlan }), id);
  expect(api.operations.activateLearningPlan).toHaveBeenCalledExactlyOnceWith(originalPlan);
  expect(getLearningPlanGeneration(id).status).toBe("completed");
});

it("does not publish or activate an infeasible schedule", async () => {
  const id = crypto.randomUUID();
  api.integrations.Core.InvokeLLM.mockResolvedValueOnce({ roadmap: "outline" }).mockResolvedValueOnce({ ...JSON.parse(audit), audit_passed: false, corrected_plan: "", issues: ["Add another day"] });
  await startLearningPlanGeneration(id, form);
  expect(getLearningPlanGeneration(id)).toMatchObject({ status: "failed", errorKey: "setup.infeasible", issue: "Add another day" });
  expect(api.entities.LearningPlan.create).not.toHaveBeenCalled();
  expect(api.operations.activateLearningPlan).not.toHaveBeenCalled();
});
