import { dataOrThrow, expect, noOverflow, seedHistory, signIn, studentSetup, test } from "./helpers";

function utcDay(offset = 0) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

async function addMistake(admin, account, plan, question, daysAgo, answer = "3") {
  return dataOrThrow(await admin.from("error_book_entries").insert({
    owner_id: account.id,
    created_by: account.email,
    plan_id: plan.id,
    day_number: 1,
    original_question: question,
    correct_answer: answer,
    error_reason: "Count each side once.",
    core_test_point: "Shapes",
    question_type: "basic",
    created_at: utcDay(-daysAgo) + "T00:00:00Z",
  }).select("id").single()).id;
}

test("due mistakes can be retried and reviewed across reloads and archived plans", async ({ page, accounts }) => {
  const account = await accounts.register();
  await studentSetup(page);
  const { plan } = await seedHistory(accounts.admin, account);
  const again = await addMistake(accounts.admin, account, plan, "Count the sides of this triangle.", 3);
  const recalled = await addMistake(accounts.admin, account, plan, "How many edges surround a triangle?", 2);
  await addMistake(accounts.admin, account, plan, "This legacy entry has no answer.", 5, null);
  dataOrThrow(await accounts.admin.from("learning_plans").update({ status: "archived" }).eq("id", plan.id));
  await page.setViewportSize({ width: 360, height: 740 });
  await page.reload();
  const review = page.getByRole("link", { name: /Today’s Review/ });
  await expect(review).toContainText("Questions due today: 2");
  await review.click();
  await expect(page.getByText("Count the sides of this triangle.", { exact: true })).toBeVisible();
  await expect(page.getByText("Count each side once.", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Check answer" })).toBeDisabled();
  await page.getByLabel("Your answer").fill("2");
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.getByText("Count each side once.", { exact: true })).toBeVisible();
  await page.route("**/rpc/record_mistake_review", (route) =>
    route.fulfill({ status: 503, json: { message: "Temporary outage" } }), { times: 1 });
  const practiceAgain = page.getByRole("button", { name: "Practice again" });
  await practiceAgain.click();
  await expect(page.getByRole("alert")).toContainText("couldn’t be saved");
  await expect(page.getByLabel("Your answer")).toHaveValue("2");
  await practiceAgain.click();
  await expect(page.getByText(/^Saved. Review again/)).toBeVisible();
  await page.reload();
  await expect(page.getByText("How many edges surround a triangle?", { exact: true })).toBeVisible();
  await page.getByLabel("Your answer").fill("3");
  await page.getByRole("button", { name: "Check answer" }).click();
  await page.getByRole("button", { name: "I got it right" }).click();
  await page.getByRole("button", { name: "See summary" }).click();
  await expect(page.getByText("Questions reviewed: 1")).toBeVisible();
  await expect(page.getByText(/^Next review on /)).toBeVisible();
  await noOverflow(page);
  const results = dataOrThrow(await accounts.admin.from("mistake_reviews")
    .select("error_id,recalled,interval_days,next_due_on").in("error_id", [again, recalled]));
  expect(results).toEqual(expect.arrayContaining([
    { error_id: again, recalled: false, interval_days: 1, next_due_on: utcDay(1) },
    { error_id: recalled, recalled: true, interval_days: 3, next_due_on: utcDay(3) },
  ]));
  expect(results).toHaveLength(2);
  await page.reload();
  await expect(page.getByText("Nothing due today", { exact: true })).toBeVisible();
  await addMistake(accounts.admin, account, plan, "Only the original learner can see this due question.", 3);
  await page.getByRole("button", { name: "Navigation" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await accounts.register();
  await studentSetup(page);
  await page.goto("/#/TodayReview");
  await expect(page.getByText("New mistakes with answers appear here the next day.")).toBeVisible();
  await expect(page.getByText("Only the original learner can see this due question.")).toHaveCount(0);
});

test("the due count covers the full queue and a learner can start the next batch", async ({ page, accounts }) => {
  const account = await accounts.register();
  await studentSetup(page);
  const { plan } = await seedHistory(accounts.admin, account);
  for (let number = 1; number <= 6; number++) {
    await addMistake(accounts.admin, account, plan, "Practice card " + number, 8 - number);
  }
  await page.reload();
  const review = page.getByRole("link", { name: /Today’s Review/ });
  await expect(review).toContainText("Questions due today: 6");
  await review.click();
  for (let number = 1; number <= 5; number++) {
    await expect(page.getByRole("heading", { name: `Question ${number} of 5` })).toBeVisible();
    await expect(page.getByText("Practice card " + number, { exact: true })).toBeVisible();
    await page.getByLabel("Your answer").fill("3");
    await page.getByRole("button", { name: "Check answer" }).click();
    await page.getByRole("button", { name: "I got it right" }).click();
    await page.getByRole("button", { name: number === 5 ? "See summary" : "Next question" }).click();
  }
  await expect(page.getByText("Questions reviewed: 5")).toBeVisible();
  await expect(page.getByText("Questions due today: 1")).toBeVisible();
  await page.getByRole("button", { name: "Review another batch" }).click();
  await expect(page.getByRole("heading", { name: "Question 1 of 1" })).toBeVisible();
  await expect(page.getByText("Practice card 6", { exact: true })).toBeVisible();
});

test("review intervals grow through 14 and 30 days and reset after a miss without any model requests", async ({ page, accounts }) => {
  const account = await accounts.register();
  await studentSetup(page);
  const { plan } = await seedHistory(accounts.admin, account);
  const intervals = [[7, 14], [14, 30], [30, 30], [30, 1]];
  const ids = [];
  for (const [i, [prior]] of intervals.entries()) {
    const id = await addMistake(accounts.admin, account, plan, "Spaced question " + i, 55);
    ids.push(id);
    dataOrThrow(await accounts.admin.from("mistake_reviews").insert({
      error_id: id, reviewed_on: utcDay(-prior - 4 + i), due_on: utcDay(-prior - 4 + i),
      recalled: true, interval_days: prior,
    }));
  }
  const aiCalls = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/functions/v1/ai")) aiCalls.push(request.method());
  });
  await page.goto("/#/TodayReview");
  for (const [i, [, expected]] of intervals.entries()) {
    await expect(page.getByText("Spaced question " + i, { exact: true })).toBeVisible();
    await page.getByLabel("Your answer").fill(expected === 1 ? "2" : "3");
    await page.getByRole("button", { name: "Check answer" }).click();
    await page.getByRole("button", { name: expected === 1 ? "Practice again" : "I got it right" }).click();
    await expect(page.getByText(/^Saved. Review again/)).toBeVisible();
    const saved = dataOrThrow(await accounts.admin.from("mistake_reviews").select("interval_days,next_due_on")
      .eq("error_id", ids[i]).eq("reviewed_on", utcDay()).single());
    expect(saved).toEqual({ interval_days: expected, next_due_on: utcDay(expected) });
    await page.getByRole("button", { name: i === 3 ? "See summary" : "Next question" }).click();
  }
  expect(aiCalls).toEqual([]);
});

test("simultaneous self-ratings save once and a later successful review lengthens the interval", async ({ page, browser, accounts }) => {
  const account = await accounts.register();
  await studentSetup(page);
  const { plan } = await seedHistory(accounts.admin, account);
  const id = await addMistake(accounts.admin, account, plan, "Recall this shape again.", 8);
  dataOrThrow(await accounts.admin.from("mistake_reviews").insert({
    error_id: id, due_on: utcDay(-7), reviewed_on: utcDay(-3), recalled: true, interval_days: 3,
  }));
  const second = await browser.newPage({ locale: "en-US", baseURL: new URL(page.url()).origin });
  try {
    await second.goto("/");
    await signIn(second, account);
    await expect(second).toHaveURL(/#\/Dashboard$/);
    await Promise.all([page, second].map(async (tab) => {
      await tab.goto("/#/TodayReview");
      await expect(tab.getByText("Recall this shape again.", { exact: true })).toBeVisible();
      await tab.getByLabel("Your answer").fill("3");
      await tab.getByRole("button", { name: "Check answer" }).click();
    }));
    await Promise.all([page, second].map((tab) => tab.getByRole("button", { name: "I got it right" }).click()));
    await Promise.all([page, second].map((tab) => expect(tab.getByText(/^Saved. Review again/)).toBeVisible()));
    const rows = dataOrThrow(await accounts.admin.from("mistake_reviews").select("interval_days,next_due_on")
      .eq("error_id", id).order("due_on"));
    expect(rows).toEqual([
      { interval_days: 3, next_due_on: utcDay() },
      { interval_days: 7, next_due_on: utcDay(7) },
    ]);
  } finally {
    await second.close();
  }
});
