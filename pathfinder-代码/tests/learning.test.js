import { afterEach, expect, it, vi } from "vitest";
import { readAnswers, writeAnswers } from "../src/lib/answer-drafts";
import { isSupabaseConfigured } from "../src/lib/auth-config";
import { plannedDays, planFinished } from "../src/lib/plan-duration";
import { lessonQuestions } from "../src/lib/learning-content";
import { activePlanForUserQueryKey, fetchActivePlanForUser } from "../src/lib/learning-plans";

const filter = vi.hoisted(() => vi.fn());
vi.mock("@/api/base44Client", () => ({ base44: { entities: { LearningPlan: { filter } } } }));
afterEach(() => {
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  vi.clearAllMocks();
});

it.each([
  ["", "key"], ["invalid", "key"], ["https://your-project-ref.supabase.co", "key"],
  ["https://real.example.test", "your_supabase_publishable_or_anon_key"],
  ["https://real.example.test", ""], ["ftp://bad.example.test", "key"],
])("rejects an incomplete or example configuration %s", (url, key) => {
  expect(isSupabaseConfigured(url, key)).toBe(false);
});

it("accepts local development and real API hosts", () => {
  expect(isSupabaseConfigured("http://127.0.0.1:54321", "local")).toBe(true);
  expect(isSupabaseConfigured("https://auth.example.test", "public")).toBe(true);
});

it("keys the personal plan by account and never runs a query without an owner", async () => {
  expect(activePlanForUserQueryKey("one")).not.toEqual(activePlanForUserQueryKey("two"));
  expect(await fetchActivePlanForUser(null)).toBeNull();
  expect(filter).not.toHaveBeenCalled();
  filter.mockResolvedValueOnce([{ id: "a", status: "active", created_at: "2025-10-01" },
    { id: "b", status: "active", created_at: "2026-01-01" }]);
  expect((await fetchActivePlanForUser("owner")).id).toBe("b");
  expect(filter).toHaveBeenCalledWith({ owner_id: "owner", status: "active" }, "-created_date", 100);
});

it("restores only drafts for the matching user and lesson and removes them after grading", () => {
  const answers = { basic: ["1"], advanced: [] };
  expect(writeAnswers("one", "a", answers)).toBe(true);
  expect(readAnswers("one", "a")).toEqual(answers);
  expect(readAnswers("one", "b")).toBeNull();
  expect(readAnswers("two", "a")).toBeNull();
  writeAnswers("one", "a", null);
  expect(readAnswers("one", "a")).toBeNull();
});

it("can still submit answers when private storage is unavailable", () => {
  vi.stubGlobal("sessionStorage", { setItem() { throw new Error("storage disabled"); } });
  expect(writeAnswers("one", "a", { basic: ["1"], advanced: [] })).toBe(false);
});

it("displays the question matching each answer index, including legacy Markdown", () => {
  const lesson = ["### Basic Minimum Questions", "**2.** Two?", "1. One?", "### Group 2: Advanced Sprint Questions",
    "1) More?", "## 4. Answer Submission Format"].join("\n");
  const questions = lessonQuestions(lesson);
  expect(questions.basic.slice(0, 2)).toEqual(["One?", "Two?"]);
  expect(questions.advanced[0]).toBe("More?");
});

it.each([["3 days", 3], ["2 weeks", 14], ["7 天", 7], ["3周", 21], ["1 month", 29],
  ["2 months (8 weeks)", 60], ["flexible", null], ["-2", null], ["0 days", null]])("understands %s", (total_duration, count) => {
  expect(plannedDays({ total_duration, start_date: "2024-02-01" })).toBe(count);
});

it("only completes the course after grading the final lesson", () => {
  const plan = { total_duration: "2 days" };
  expect(planFinished(plan, { day_number: 2, status: "pending_answers" })).toBe(false);
  expect(planFinished(plan, { day_number: 1, status: "completed" })).toBe(false);
  expect(planFinished(plan, { day_number: 2, status: "completed" })).toBe(true);
});
