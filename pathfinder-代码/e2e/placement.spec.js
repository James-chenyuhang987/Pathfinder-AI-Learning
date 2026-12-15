import { test, expect, dataOrThrow, noOverflow, screenshot, studentSetup } from "./helpers";

async function start(page, accounts) {
  const student = await accounts.register();
  await studentSetup(page);
  await page.getByRole("link", { name: "New Learning Plan" }).click();
  await page.getByRole("button", { name: "Try Addition within 100" }).click();
  const next = page.getByRole("button", { name: "Continue", exact: true });
  await next.click();
  await page.locator("#plan-current_foundation").fill("I can count to one hundred");
  await page.getByRole("button", { name: "Take placement quiz" }).click();
  return { next, student };
}

async function choose(page, answers) {
  for (const [i, value] of answers.entries()) {
    await page.locator("fieldset").nth(i).getByRole("radio").nth(value).check();
  }
}

test("placement is optional and only applied to a supported addition program", async ({ page, accounts }) => {
  const { next } = await start(page, accounts);
  await page.setViewportSize({ width: 360, height: 740 });
  await noOverflow(page);
  await expect(page.getByRole("button", { name: "Use my result" })).toBeDisabled();
  await expect(next).toBeDisabled();
  await page.getByRole("button", { name: "Skip quiz" }).click();
  await next.click();
  await expect(page.locator("#plan-total_duration")).toBeVisible();
  const back = page.getByRole("button", { name: "Back", exact: true });
  await back.click();
  await page.getByRole("button", { name: "Take placement quiz" }).click();
  await choose(page, [1, 2, 0, 1, 2, 0]);
  await page.getByRole("button", { name: "Use my result" }).click();
  await expect(page.getByText(/6 of 6 correct.*with carrying/)).toBeVisible();
  await back.click();
  await page.locator("#plan-program_name").fill("English grammar");
  await next.click();
  await expect(page.getByText(/Placement quiz/)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#plan-current_foundation")).toHaveValue("I can count to one hundred");
  await expect(page.getByText(/6 of 6 correct/)).toHaveCount(0);
});

test("@model six-question placement changes the first lesson and skill retests survive reload", async ({ page, accounts }) => {
  test.skip(process.env.PATHFINDER_LIVE_MODEL !== "1", "Requires a running local model");
  test.setTimeout(530000);
  const { next, student } = await start(page, accounts);
  const answers = [1, 2, 0, 0, 0, 1];
  await choose(page, answers);
  await page.getByRole("button", { name: "Use my result" }).click();
  await expect(page.getByText(/3 of 6 correct.*without carrying/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/3 of 6 correct.*without carrying/)).toBeVisible();
  await next.click();
  for (const [key, value] of [
    ["total_duration", "5 days"], ["start_date", null],
    ["minimum_goal", "Add two numbers within 100"], ["sprint_goal", "Add two numbers with carrying"],
    ["daily_available_minutes", "30"],
  ]) {
    if (value !== null) await page.locator("#plan-" + key).fill(value);
    await next.click();
  }
  await page.getByRole("button", { name: "Generate Learning Plan" }).click();
  const dashboard = page.getByRole("button", { name: /Go to Dashboard/i });
  await expect(dashboard.or(page.getByRole("button", { name: /Resume/ })).first()).toBeVisible({ timeout: 420000 });
  await dashboard.click();
  const plan = dataOrThrow(await accounts.admin.from("learning_plans").select("*")
    .eq("owner_id", student.id).eq("status", "active").single());
  expect(plan.placement_answers).toEqual(answers);
  const lesson = dataOrThrow(await accounts.admin.from("check_in_records").select("content")
    .eq("plan_id", plan.id).single());
  expect(lesson.content).toContain("1. 21 + 35 = ?\n2. 34 + 14 = ?\n3. 62 + 17 = ?");
  await page.getByRole("link", { name: "View skill progress" }).click();
  await expect(page.getByRole("button", { name: /Tens and ones.*Practicing/ })).toBeVisible();
  const carrying = page.getByRole("button", { name: /Adding with carrying.*Needs practice/ });
  await carrying.click();
  await expect(page.getByText("Your choice: 35")).toBeVisible();
  await expect(page.getByText("Answer: 45")).toBeVisible();
  await screenshot(page, "skill-history");
  const retest = page.getByRole("button", { name: "Take a retest" });
  await retest.click();
  await choose(page, [0, 2]);
  const submit = page.getByRole("button", { name: "Submit retest" });
  await submit.click();
  await expect(page.getByRole("button", { name: /Adding with carrying.*Practicing/ })).toBeVisible();
  await retest.click();
  await choose(page, [0, 1]);
  await submit.click();
  const passed = page.getByRole("button", { name: /Adding with carrying.*Retest passed/ });
  await expect(passed).toBeVisible();
  await page.reload();
  await page.setViewportSize({ width: 360, height: 740 });
  await passed.click();
  await expect(page.getByText(/Retest · 2 of 2 correct/)).toBeVisible();
  await expect(page.getByText(/Retest · 1 of 2 correct/)).toBeVisible();
  await expect(page.getByText(/Placement · 0 of 2 correct/)).toBeVisible();
  await noOverflow(page);
  await screenshot(page, "skill-passed-mobile");
});
