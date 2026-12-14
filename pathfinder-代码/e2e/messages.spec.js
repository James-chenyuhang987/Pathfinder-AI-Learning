import { dataOrThrow, expect, noOverflow, screenshot, studentSetup, test } from "./helpers";

test("an open inbox receives the first message of a new conversation without a reload", async ({ page, accounts, browser }) => {
  const recipient = await accounts.register();
  await studentSetup(page);
  const sender = await browser.newPage({ locale: "en-US", baseURL: new URL(page.url()).origin });
  try {
    await accounts.register(sender);
    await studentSetup(sender);
    await page.goto("/#/Messages");
    await expect(page.getByRole("heading", { name: "Private Messages" })).toBeVisible();
    await sender.goto("/#/PublicProfile?user=" + recipient.id);
    await sender.getByRole("button", { name: "Send message" }).click();
    const text = "Meet in the library after class?";
    await sender.getByPlaceholder("Write a message...").fill(text);
    await sender.getByRole("button", { name: "Send message" }).click();
    await expect(sender.getByPlaceholder("Write a message...")).toHaveValue("");
    const preview = page.getByRole("button", { name: /Meet in the library/ });
    await expect(preview).toBeVisible({ timeout: 8000 });
    await expect(preview.getByText("1", { exact: true })).toBeVisible();
    await preview.click();
    await expect(page.locator("section").getByText(text, { exact: true })).toHaveCount(1);
    await expect(preview.getByText("1", { exact: true })).toHaveCount(0);
  } finally {
    await sender.close();
  }
});

test("a disconnected inbox catches up without losing a draft in another conversation", async ({ page, accounts }) => {
  const self = await accounts.register();
  await studentSetup(page);
  const partners = [await accounts.fixtureUser("Amber"), await accounts.fixtureUser("Charlie")];
  const threads = dataOrThrow(await accounts.admin.from("direct_message_threads").insert(partners.map((partner) => {
    const [participant_a, participant_b] = [self.id, partner.id].sort();
    return { participant_a, participant_b };
  })).select("id"));
  let blocked = false;
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
    blocked = true;
    return socket.close();
  });
  await page.goto("/#/Messages?thread=" + threads[0].id);
  await page.reload();
  const draft = page.getByPlaceholder("Write a message...");
  await draft.fill("Note for Amber");
  await expect.poll(() => blocked).toBe(true);
  dataOrThrow(await accounts.admin.from("direct_messages").insert({
    thread_id: threads[1].id, sender_id: partners[1].id, content: "Question from Charlie",
  }));
  await expect(page.getByRole("button", { name: /Question from Charlie/ })).toBeVisible({ timeout: 8000 });
  await expect(page.locator("section").getByText("Question from Charlie")).toHaveCount(0);
  await expect(draft).toHaveValue("Note for Amber");
});

test("the newest message stays visible beyond the first thousand rows after reload", async ({ page, accounts }) => {
  const account = await accounts.register();
  await studentSetup(page);
  const other = await accounts.fixtureUser("Study partner");
  const [participant_a, participant_b] = [account.id, other.id].sort();
  const thread = dataOrThrow(await accounts.admin.from("direct_message_threads")
    .insert({ participant_a, participant_b }).select("id").single());
  const history = Array.from({ length: 1001 }, (_, index) => ({
    thread_id: thread.id, sender_id: other.id, content: "Practice note " + (index + 1),
    created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
  }));
  dataOrThrow(await accounts.admin.from("direct_messages").insert(history));
  await page.goto("/#/Messages?thread=" + thread.id);
  const conversation = page.locator("section");
  await expect(conversation.getByText("Practice note 1001", { exact: true })).toBeVisible();
  await page.getByPlaceholder("Write a message...").fill("I finished the last example");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByPlaceholder("Write a message...")).toHaveValue("");
  await page.reload();
  await expect(conversation.getByText("I finished the last example", { exact: true })).toHaveCount(1);
  await expect(conversation.getByText(/^Practice note /)).toHaveCount(1001);
});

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
