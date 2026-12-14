import { test as base, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { localStatus } from "../scripts/local-stack.mjs";

const { API_URL, SERVICE_ROLE_KEY } = localStatus();
const admin = createClient(API_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
export const test = base.extend({
  accounts: async ({ page }, use) => {
    const created = [];
    const crashes = [];
    page.on("pageerror", (error) => crashes.push(error.message));
    const register = async (target = page) => {
      const email = "pf-" + randomUUID().slice(0, 12) + "@example.test";
      const password = randomUUID() + "A1!";
      await target.goto("/");
      await target.getByRole("tab", { name: "Create Account" }).click();
      await target.getByLabel("Email", { exact: true }).fill(email);
      await target.getByLabel("Password", { exact: true }).fill(password);
      await target.getByLabel("Confirm Password", { exact: true }).fill(password);
      const response = target.waitForResponse((r) => new URL(r.url()).pathname === "/auth/v1/signup" && r.request().method() === "POST", { timeout: 30000 });
      await target.getByRole("button", { name: "Create Account" }).click();
      const signup = await response;
      expect(signup.status()).toBe(200);
      const { user } = await signup.json();
      expect(user.email).toBe(email);
      created.push(user.id);
      await expect(target.getByText("How will you use Pathfinder?")).toBeVisible();
      return { email, password, id: user.id };
    };
    const fixtureUser = async (fullName) => {
      const email = "pf-" + randomUUID() + "@example.test";
      const { user } = dataOrThrow(await admin.auth.admin.createUser({
        email, password: randomUUID() + "A1!", email_confirm: true, user_metadata: { full_name: fullName },
      }));
      created.push(user.id);
      return user;
    };
    try {
      await use({ register, fixtureUser, admin });
    } finally {
      const cleanups = await Promise.allSettled(created.reverse().map(async (id) => {
        dataOrThrow(await admin.auth.admin.deleteUser(id));
      }));
      const failed = cleanups.filter((result) => result.status === "rejected");
      if (failed.length) throw new Error("Failed to clean up " + failed.length + " temporary local users.");
      expect(crashes).toEqual([]);
    }
  },
});
export { expect };
export async function signIn(page, account) {
  await page.getByLabel("Email", { exact: true }).fill(account.email);
  const password = page.getByLabel("Password", { exact: true });
  await password.fill(account.password);
  await password.press("Enter");
}
export async function noOverflow(page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
}
export async function screenshot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "test-results/" + name + ".png", animations: "disabled" });
}
export async function studentSetup(page) {
  await page.getByText("I'm a Student").click();
  await page.getByRole("button", { name: /Skip.*join a class later/ }).click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/#\/Dashboard$/);
}

export function dataOrThrow({ data, error }) {
  if (error) throw new Error([error.code, error.message].join(" "));
  return data;
}

// Fixtures are written only to the isolated local database under temporary
// accounts. All application reads and writes run under normal user sessions.
export async function seedHistory(admin, account, count = 2) {
  const owner = { owner_id: account.id, created_by: account.email };
  const plan = dataOrThrow(await admin.from("learning_plans").insert({
    ...owner, program_name: "Exploring triangles", current_foundation: "Basic shapes",
    total_duration: count + " days", current_day: count, minimum_goal: "Classify triangles",
    sprint_goal: "Find angles", start_date: "2026-01-01", full_plan_content: "Day 1 - Three sides", status: "active",
  }).select().single());
  const records = Array.from({ length: count }, (_, index) => ({
    ...owner, plan_id: plan.id, date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    day_number: index + 1, status: "completed", content: "Lesson number " + (index + 1), generated_by_server: true,
    grading_result: "Feedback for lesson " + (index + 1), basic_accuracy: 80, advanced_accuracy: 60, overall_accuracy: 73,
  }));
  const rows = dataOrThrow(await admin.from("check_in_records").insert(records).select("id,day_number"));
  const first = rows.find((row) => row.day_number === 1);
  dataOrThrow(await admin.from("error_book_entries").insert({
    ...owner, plan_id: plan.id, check_in_id: first.id, day_number: 1, original_question: "How many sides?",
    user_answer: "2", correct_answer: "3", error_reason: "Each triangle has three sides.", core_test_point: "Triangles", question_type: "basic",
  }));
  return { plan, first };
}
