import { test, dataOrThrow, expect, noOverflow, screenshot, studentSetup, seedHistory, signIn } from "./helpers";

test("old lesson beyond the first 100, missing links, completed plan and knowledge graph", async ({ page, accounts }) => {
  const user = await accounts.register();
  await studentSetup(page);
  const { first } = await seedHistory(accounts.admin, user, 101);
  await page.reload();
  await expect(page.getByText("101 of 101 lessons complete")).toBeVisible();
  await page.goto("/#/DailyCheckIn?record_id=" + first.id);
  await expect(page.getByText("Feedback for lesson 1", { exact: true })).toBeVisible();
  await page.goto("/#/DailyCheckIn?record_id=missing");
  await expect(page.getByRole("alert")).toContainText("unavailable");
  await expect(page.getByText("Feedback for lesson 101")).toHaveCount(0);
  await page.getByRole("button", { name: "Open current lesson" }).click();
  await expect(page.getByText("Feedback for lesson 101")).toBeVisible();
  await expect(page.getByText("Plan complete", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Knowledge Graph", exact: true }).click();
  await expect(page.getByText("Triangles", { exact: false }).first()).toBeVisible();
  await page.setViewportSize({ width: 375, height: 720 });
  await screenshot(page, "mobile-graph");
  await noOverflow(page);
});

test("profile name and earned EXP persist, account switch isolates grades and purchases", async ({ page, accounts }) => {
  const user = await accounts.register();
  await studentSetup(page);
  await seedHistory(accounts.admin, user);
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.getByLabel("Display name").fill("Alpine Learner");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Profile updated")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Display name")).toHaveValue("Alpine Learner");
  await page.getByRole("link", { name: "EXP Shop" }).click();
  await page.getByRole("button", { name: "Redeem and equip" }).first().click();
  await expect(page.getByRole("button", { name: "Use no frame" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Use no frame" }).click();
  await expect(page.getByRole("button", { name: "Equip", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await accounts.register();
  await studentSetup(page);
  await expect(page.getByText("Exploring triangles")).toHaveCount(0);
  await expect(page.getByText("Alpine Learner")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Create Learning Plan" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, user);
  await expect(page.getByText("Exploring triangles", { exact: true })).toBeVisible();
});

test("student can review a mistake after a failed save without losing it", async ({ page, accounts }) => {
  const user = await accounts.register();
  await studentSetup(page);
  await seedHistory(accounts.admin, user);
  await page.getByRole("link", { name: "Error Book", exact: true }).first().click();
  await page.getByText("Show explanation").click();
  await expect(page.getByText("Each triangle has three sides.")).toBeVisible();
  let fail = true;
  await page.route("**/rest/v1/error_book_entries?*", async (route) => {
    if (route.request().method() === "PATCH" && fail) {
      fail = false;
      return route.fulfill({ status: 503, json: { message: "Temporarily unavailable" } });
    }
    return route.continue();
  });
  const review = page.getByRole("checkbox").first();
  await review.click();
  await expect(page.getByRole("alert")).toContainText("couldn’t be saved");
  await expect(review).not.toBeChecked();
  await review.click();
  await expect(review).toBeChecked();
  await page.reload();
  await expect(review).toBeChecked();
});

test("batch-created mistakes retain their order and reviewed status after reload", async ({ page, accounts }) => {
  const user = await accounts.register();
  await studentSetup(page);
  const { plan, first } = await seedHistory(accounts.admin, user);
  const entries = dataOrThrow(await accounts.admin.from("error_book_entries")
    .insert(Array.from({ length: 8 }, (_, i) => ({
      owner_id: user.id, created_by: user.email, plan_id: plan.id, check_in_id: first.id,
      day_number: 1, question_type: "basic", core_test_point: "Side lengths",
      original_question: "Question " + i, correct_answer: "3", user_answer: "4",
      error_reason: "Count the sides",
    }))).select("id,created_at"));
  expect(new Set(entries.map((row) => row.created_at)).size).toBe(1);
  await page.goto("/#/ErrorBook");
  const items = page.locator("li[data-entry-id]");
  await expect(items).toHaveCount(9);
  const order = await items.evaluateAll((nodes) => nodes.map((node) => node.dataset.entryId));
  expect(order.slice(0, 8)).toEqual(entries.map((item) => item.id).sort());
  const review = items.first().getByRole("checkbox");
  await review.click();
  await expect(review).toBeChecked();
  await expect(review).toBeEnabled();
  await page.reload();
  await expect(items).toHaveCount(9);
  expect(await items.evaluateAll((nodes) => nodes.map((node) => node.dataset.entryId))).toEqual(order);
  await expect(review).toBeChecked();
});
