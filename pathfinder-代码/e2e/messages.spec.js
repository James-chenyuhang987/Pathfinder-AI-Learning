import { dataOrThrow, expect, noOverflow, screenshot, studentSetup, test } from "./helpers";

test("two accounts can contact each other from a profile and receive replies", async ({ page, accounts, browser }) => {
  const author = await accounts.register();
  await studentSetup(page);
  const other = await browser.newPage({ locale: "en-US", baseURL: new URL(page.url()).origin });
  try {
    const recipient = await accounts.register(other);
    await studentSetup(other);
    await page.goto("/#/PublicProfile?user=" + recipient.id);
    await page.getByRole("button", { name: "Send message" }).click();
    const compose = page.getByPlaceholder("Write a message...");
    await compose.fill("Which chapter shall we review?");
    await compose.press("Enter");
    await expect(page.getByText("Which chapter shall we review?", { exact: true }).first()).toBeVisible();
    await other.goto("/#/Messages");
    await other.getByText("Which chapter shall we review?", { exact: true }).first().click();
    await other.getByPlaceholder("Write a message...").fill("Chapter three");
    await other.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByText("Chapter three", { exact: true }).last()).toBeVisible({ timeout: 22000 });
    await page.reload();
    await expect(page.getByText("Chapter three", { exact: true }).last()).toBeVisible();
    await page.setViewportSize({ width: 360, height: 740 });
    await screenshot(page, "mobile-messages");
    await noOverflow(page);
    expect(author.id).not.toBe(recipient.id);
  } finally {
    await other.close();
  }
});

test("a delayed send failure restores a draft only to the intended recipient", async ({ page, accounts }) => {
  const author = await accounts.register();
  await studentSetup(page);
  const recipients = [await accounts.fixtureUser("Amber"), await accounts.fixtureUser("Charlie")];
  const threads = dataOrThrow(await accounts.admin.from("direct_message_threads").insert(recipients.map((recipient) => {
    const [participant_a, participant_b] = [author.id, recipient.id].sort();
    return { participant_a, participant_b };
  })).select("id"));
  await page.goto("/#/Messages?thread=" + threads[0].id);
  const compose = page.getByPlaceholder("Write a message...");
  const first = "Only for the original recipient";
  const second = "A different draft";
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route("**/rpc/send_direct_message", async (route) => {
    await gate;
    await route.fulfill({ status: 400, json: { message: "Simulated failure" } });
  }, { times: 1 });
  await compose.fill(first);
  await compose.press("Enter");
  await expect(compose).toBeDisabled();
  await page.getByRole("button", { name: /Charlie/ }).click();
  await expect(compose).toHaveValue("");
  await compose.fill(second);
  const response = page.waitForResponse((event) => event.url().endsWith("/rpc/send_direct_message"));
  release();
  await response;
  await page.getByRole("button", { name: /Amber/ }).click();
  await expect(page.getByRole("alert")).toContainText("could not be sent");
  await expect(compose).toHaveValue(first);
  await page.getByRole("button", { name: /Charlie/ }).click();
  await expect(compose).toHaveValue(second);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/#/Messages?thread=missing");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("button", { name: /Amber/ })).toBeVisible();
});
