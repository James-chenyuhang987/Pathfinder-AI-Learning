import { test, expect, studentSetup, noOverflow, screenshot } from "./helpers";

test("guide initialization failure waits for a manual retry", async ({ page, accounts }) => {
  await accounts.register();
  await studentSetup(page);
  let attempts = 0;
  await page.route("**/functions/v1/ai", async (route) => {
    attempts++;
    await route.fulfill({ status: 502, json: { error: "Model temporarily unavailable" } });
  });
  await page.getByRole("navigation").getByRole("link", { name: "Socratic Guide" }).click();
  await expect(page.getByRole("alert")).toContainText("guide could not start");
  await expect(page.getByRole("button", { name: "New session" })).toBeEnabled();
  expect(attempts).toBe(1);
  await page.getByRole("button", { name: "New session" }).click();
  await expect.poll(() => attempts).toBe(2);
  await expect(page.getByRole("alert")).toContainText("guide could not start");
});

test("@model AI guide persists across refresh and restores a failed send", async ({ page, accounts }) => {
  test.skip(process.env.PATHFINDER_LIVE_MODEL !== "1", "Requires local model");
  test.setTimeout(300000);
  const account = await accounts.register();
  await studentSetup(page);
  await page.getByRole("navigation").getByRole("link", { name: "Socratic Guide" }).click();
  const compose = page.getByRole("textbox", { name: /Share your thoughts/ });
  await expect(compose).toBeEnabled({ timeout: 130000 });
  const prompt = "Why does changing the order of two numbers leave their sum unchanged?";
  await compose.fill(prompt);
  await compose.press("Enter");
  await expect(page.getByText(prompt, { exact: true })).toBeVisible({ timeout: 130000 });
  await page.reload();
  await expect(page.getByText(prompt, { exact: true })).toBeVisible();
  const replies = await accounts.admin.from("conversation_messages").select("content").eq("owner_id", account.id).eq("role", "assistant");
  expect(replies.error).toBeNull();
  expect(replies.data).toHaveLength(2);
  for (const { content } of replies.data) {
    expect(content.trim().length).toBeGreaterThan(0);
    expect(content.length).toBeLessThanOrEqual(1800);
    expect(/<\/?(?:think|analysis)>/i.test(content)).toBe(false);
  }
  await page.route("**/functions/v1/ai", (route) => route.fulfill({ status: 503, json: { error: "Unavailable" } }), { times: 1 });
  await compose.fill("Can we draw this?");
  await compose.press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(compose).toHaveValue("Can we draw this?");
  await expect(page.getByText(prompt, { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 });
  await noOverflow(page);
  await screenshot(page, "mobile-guide");
});

test("@model forum moderation, published post, discussion, guide reply and profile link", async ({ page, accounts }) => {
  test.skip(process.env.PATHFINDER_LIVE_MODEL !== "1", "Requires local model");
  test.setTimeout(300000);
  const account = await accounts.register();
  await studentSetup(page);
  await page.getByRole("navigation").getByRole("link", { name: "Forum" }).click();
  await page.getByRole("button", { name: "Ask the Forum" }).click();
  const body = "A rectangle with sides 2 and 6 has the same area as one with sides 3 and 4. What changes if we hold the perimeter fixed instead, and why might a square be a special case?";
  await page.getByLabel("Your Question or Insight").fill("Why can two rectangles with the same area have different perimeters?");
  await page.getByLabel("Expand Your Thinking").fill(body);
  await page.getByRole("button", { name: "Submit for AI Review" }).click();
  await expect(page.getByText(/Question Approved/)).toBeVisible({ timeout: 130000 });
  await page.getByRole("button", { name: /View in Community Feed/ }).click();
  await page.getByText(/A rectangle with sides/).first().click();
  await page.getByRole("button", { name: "Upvote question" }).click();
  const reply = "What happens when we compare a 1 by 12 rectangle?";
  await page.getByPlaceholder(/Share your thoughts, challenge/).fill(reply);
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(page.getByText(reply, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ask the AI guide" }).click();
  await expect(page.getByRole("button", { name: "Ask the AI guide" })).toBeEnabled({ timeout: 130000 });
  const { data, error } = await accounts.admin.from("forum_posts").select("id,upvotes").eq("owner_id", account.id).single();
  expect(error).toBeNull();
  expect(data.upvotes).toBe(1);
  const comments = await accounts.admin.from("forum_comments").select("is_ai").eq("post_id", data.id);
  expect(comments.data.some((comment) => comment.is_ai)).toBe(true);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole("heading", { level: 1 }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshot(page, "mobile-forum");
  const replyBox = page.getByPlaceholder(/Share your thoughts, challenge/);
  await replyBox.scrollIntoViewIfNeeded();
  await expect(replyBox).toBeInViewport();
  await screenshot(page, "mobile-discussion");
  await noOverflow(page);
  await page.getByRole("button", { name: account.email.split("@")[0] }).first().click();
  await expect(page).toHaveURL(/PublicProfile\?user=/);
});
