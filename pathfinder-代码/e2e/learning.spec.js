import { test, expect, dataOrThrow, seedHistory, noOverflow, screenshot, studentSetup } from "./helpers";

test("@model create a plan, reload an answer draft, grade, revisit the result and review a mistake", async ({ page, accounts }) => {
  test.skip(process.env.PATHFINDER_LIVE_MODEL !== "1", "Requires a running local model");
  test.setTimeout(560000);
  const student = await accounts.register();
  await studentSetup(page);
  await page.getByRole("link", { name: "New Learning Plan" }).click();
  const next = page.getByRole("button", { name: "Continue", exact: true });
  for (const [key, value] of [
    ["program_name", "Addition up to twenty"],
    ["current_foundation", "I can count from 1 to 20"],
    ["total_duration", "3 days"],
    ["start_date", null],
    ["minimum_goal", "Add two positive single digit numbers"],
    ["sprint_goal", "Add three small numbers"],
    ["daily_available_minutes", "20"],
  ]) {
    if (value !== null) await page.locator("#plan-" + key).fill(value);
    if (key === "current_foundation") {
      await page.reload();
      await expect(page.locator("#plan-" + key)).toHaveValue(value);
    }
    await next.click();
  }
  page.on("pageerror", (error) => console.error("Browser exception", error.message));
  const calls = [];
  page.on("response", (r) => {
    if (r.url().endsWith("/functions/v1/ai")) {
      calls.push([r.request().postDataJSON().action, r.status()]);
      console.info("Model call", ...calls.at(-1));
    }
  });
  await page.getByRole("button", { name: "Generate Learning Plan" }).click();
  await expect(page.getByRole("button", { name: "Generate Learning Plan" })).toBeHidden();
  const preview = page.getByRole("button", { name: /Go to Dashboard/i });
  const failed = page.getByRole("button", { name: /Resume/i });
  await expect(preview.or(failed).first()).toBeVisible({ timeout: 370000 });
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.every(([, status]) => status === 200), JSON.stringify(calls)).toBeTruthy();
  await expect(failed).toHaveCount(0);
  await preview.click();
  await expect(page.getByText("Addition up to twenty", { exact: true }).first()).toBeVisible();
  await screenshot(page, "active-dashboard");
  await page.getByRole("link", { name: "Check-in", exact: true }).click();
  const practice = page.getByRole("button", { name: /Answer Questions/ }).first();
  await practice.click();
  const inputs = page.locator("main textarea");
  await expect(inputs).toHaveCount(15);
  await inputs.first().fill("0");
  await page.reload();
  await practice.click();
  await expect(inputs.first()).toHaveValue("0");
  for (let index = 1; index < 15; index++) await inputs.nth(index).fill("0");
  await screenshot(page, "practice");
  await page.getByRole("button", { name: "Submit Answers for Grading" }).click();
  await expect(page.getByText("Detailed Grading Report", { exact: false })).toBeVisible({ timeout: 150000 });
  await page.reload();
  await expect(page.getByText("Detailed Grading Report", { exact: false })).toBeVisible();
  await screenshot(page, "feedback");
  const result = await accounts.admin.from("check_in_records").select("id,overall_accuracy,basic_accuracy,advanced_accuracy").eq("owner_id", student.id).single();
  expect(result.error).toBeNull();
  expect(result.data.overall_accuracy).toBeLessThan(100);
  const errors = await accounts.admin.from("error_book_entries").select("user_answer").eq("check_in_id", result.data.id);
  expect(errors.data).toHaveLength(15 - result.data.basic_accuracy / 10 - result.data.advanced_accuracy / 20);
  expect(errors.data.every((item) => item.user_answer === "0")).toBe(true);
  expect(await page.evaluate(() => Object.keys(sessionStorage).some((key) => key.startsWith("pathfinder:answers:")))).toBe(false);
  await page.getByRole("link", { name: "Error Book" }).click();
  const entry = page.locator("li[data-entry-id]").first();
  const entryId = await entry.getAttribute("data-entry-id");
  const question = await entry.getByRole("heading").innerText();
  const review = entry.getByRole("checkbox");
  await review.click();
  await expect(review).toBeChecked();
  await expect(review).toBeEnabled();
  const savedReview = dataOrThrow(await accounts.admin.from("error_book_entries").select("review_completed")
    .eq("id", entryId).eq("owner_id", student.id).single());
  expect(savedReview.review_completed).toBe(true);
  await page.reload();
  await expect(entry).toHaveAttribute("data-entry-id", entryId);
  await expect(entry.getByRole("heading")).toHaveText(question);
  await expect(review).toBeChecked();
  await page.setViewportSize({ width: 360, height: 740 });
  await noOverflow(page);
  await page.getByRole("link", { name: "View lesson" }).first().click();
  await expect(page).toHaveURL(/record_id=/);
  await expect(page.getByText("Detailed Grading Report", { exact: false })).toBeVisible();
  await noOverflow(page);
  await page.getByRole("button", { name: "Navigation" }).click();
  await page.getByRole("link", { name: "New Learning Plan" }).click();
  await expect(page.locator("#plan-program_name")).toHaveValue("");
  await noOverflow(page);
  await page.locator("#plan-program_name").fill("Shapes");
  await page.reload();
  await expect(page.locator("#plan-program_name")).toHaveValue("Shapes");
  await page.getByRole("button", { name: "Dashboard" }).click();
  await expect(page.getByText("Addition up to twenty", { exact: true }).first()).toBeVisible();
  await noOverflow(page);
  const plans = await accounts.admin.from("learning_plans").select("status,owner_id").eq("owner_id", student.id);
  expect(plans.data).toEqual([{ status: "active", owner_id: student.id }]);
});

test("@model mobile plan replacement keeps the previous plan while offline and activates only after retry", async ({ page, accounts }) => {
  test.skip(process.env.PATHFINDER_LIVE_MODEL !== "1", "Requires a running local model");
  test.setTimeout(500000);
  await page.setViewportSize({ width: 360, height: 740 });
  const student = await accounts.register();
  await studentSetup(page);
  const { plan } = await seedHistory(accounts.admin, student);
  await page.reload();
  await expect(page.getByText("Exploring triangles", { exact: true }).first()).toBeVisible();
  const plans = async () => dataOrThrow(await accounts.admin.from("learning_plans")
    .select("id,program_name,status").eq("owner_id", student.id));
  await page.getByRole("button", { name: "Navigation" }).click();
  await page.getByRole("link", { name: "New Learning Plan" }).click();
  const program = "Addition up to twenty";
  for (const [key, value] of [
    ["program_name", program], ["current_foundation", "I can count from 1 to 20"],
    ["total_duration", "3 days"], ["start_date", null],
    ["minimum_goal", "Add two positive single digit numbers"],
    ["sprint_goal", "Add three small numbers"], ["daily_available_minutes", "20"],
  ]) {
    if (value !== null) await page.locator("#plan-" + key).fill(value);
    await noOverflow(page);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  await page.route("**/functions/v1/ai", (route) => route.abort("internetdisconnected"), { times: 1 });
  await page.getByRole("button", { name: "Generate Learning Plan" }).click();
  const retry = page.getByRole("button", { name: "Resume from Failed Step" });
  await expect(retry).toBeVisible();
  await noOverflow(page);
  await page.getByRole("button", { name: "Dashboard" }).click();
  await expect(page.getByText("Exploring triangles", { exact: true }).first()).toBeVisible();
  expect(await plans()).toEqual([{ id: plan.id, program_name: "Exploring triangles", status: "active" }]);
  await page.getByRole("button", { name: "Navigation" }).click();
  await page.getByRole("link", { name: "New Learning Plan" }).click();
  await retry.click();
  const goHome = page.getByRole("button", { name: /Go to Dashboard/i });
  await expect(goHome).toBeVisible({ timeout: 370000 });
  await noOverflow(page);
  await goHome.click();
  await expect(page.getByText(program, { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(program, { exact: true }).first()).toBeVisible();
  const saved = await plans();
  expect(saved).toHaveLength(2);
  expect(saved.find((row) => row.id === plan.id).status).toBe("archived");
  expect(saved.filter((row) => row.status === "active").map((row) => row.program_name)).toEqual([program]);
  await screenshot(page, "mobile-active-plan");
  await noOverflow(page);
});
