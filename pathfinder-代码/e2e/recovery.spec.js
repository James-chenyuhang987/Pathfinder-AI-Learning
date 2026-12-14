import { randomUUID } from "node:crypto";
import { expect, noOverflow, signIn, studentSetup, test } from "./helpers";
import { localStatus, loopbackUrl } from "../scripts/local-stack.mjs";

const { API_URL, MAILPIT_URL, INBUCKET_URL } = localStatus();
const inboxUrl = MAILPIT_URL || INBUCKET_URL;
const enabled = Boolean(inboxUrl) && process.env.PATHFINDER_LOCAL_RECOVERY !== "false";

async function recoveryLink(email, site) {
  const inbox = loopbackUrl(inboxUrl).origin + "/api/v1";
  let id;
  await expect.poll(async () => {
    const response = await fetch(inbox + "/search?query=" + encodeURIComponent("to:" + email));
    if (!response.ok) throw new Error("Local Mailpit search unavailable");
    const { messages } = await response.json();
    id = messages.find((message) => message.To.some((to) => to.Address === email))?.ID;
    return Boolean(id);
  }).toBe(true);
  if (!id || !email.endsWith("@example.test")) throw new Error("Temporary inbox required");
  try {
    const response = await fetch(inbox + "/message/" + encodeURIComponent(id));
    const { HTML } = await response.json();
    const href = HTML.match(/href="([^"]*\/auth\/v1\/verify[^"]*)"/i)?.[1];
    if (!href) throw new Error("No confirmation link in test email");
    const verify = new URL(href.replaceAll("&amp;", "&"));
    if (verify.origin !== new URL(API_URL).origin) throw new Error("Unexpected verification host");
    const verification = await fetch(verify, { redirect: "manual" });
    const callback = new URL(verification.headers.get("location"));
    if (callback.origin !== site || !callback.searchParams.has("code")) throw new Error("Unexpected recovery redirect");
    return callback.href;
  } finally {
    const deletion = await fetch(inbox + "/messages", {
      method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ IDs: [id] }),
    });
    if (!deletion.ok) throw new Error("Temporary recovery email could not be cleaned up");
  }
}

test("local password recovery verifies the link and replaces the password", async ({ page, accounts }) => {
  test.skip(!enabled, "Local Supabase Mailpit is disabled");
  const user = await accounts.register();
  await studentSetup(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(user.email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  const callback = await recoveryLink(user.email, new URL(page.url()).origin);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(callback);
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  expect(new URL(page.url()).search.length).toBe(0);
  await noOverflow(page);
  await page.reload();
  const next = randomUUID() + "Z9!";
  await page.getByLabel("New password", { exact: true }).fill(next);
  const confirmation = page.getByLabel("Confirm Password", { exact: true });
  await confirmation.fill(next + "x");
  const submit = page.getByRole("button", { name: "Save new password" });
  await submit.click();
  await expect(page.getByRole("alert")).toBeVisible();
  await confirmation.fill(next);
  await submit.click();
  await expect(page.getByText("Your password has been updated.")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, user);
  await expect(page.getByRole("alert")).toContainText("email or password is incorrect");
  await signIn(page, { ...user, password: next });
  await expect(page.getByRole("link", { name: "Create Learning Plan" })).toBeVisible();
});

test("bad recovery link and mail throttling are recoverable without a signed-in session", async ({ page }) => {
  await page.goto("/?recover=1&error=access_denied&error_code=otp_expired");
  await expect(page.getByRole("alert")).toContainText("expired");
  await expect(page).not.toHaveURL(/recover|expired/);
  if (!enabled) {
    await expect(page.getByRole("button", { name: "Forgot your password?" })).toHaveCount(0);
    return;
  }
  await page.route("**/auth/v1/recover**", (route) => route.fulfill({
    status: 429, json: { code: "over_email_send_rate_limit", message: "rate limit" },
  }));
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  await page.getByLabel("Email", { exact: true }).fill("pf-throttled@example.test");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("alert")).toContainText(/too many/i);
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("a second tab can complete recovery, then both tabs show the same account", async ({ page, accounts, context }) => {
  test.skip(!enabled, "Local Supabase Mailpit is disabled");
  const user = await accounts.register();
  await studentSetup(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  const callback = await recoveryLink(user.email, new URL(page.url()).origin);
  const other = await context.newPage();
  try {
    await other.goto(callback);
    const password = randomUUID() + "X2!";
    await other.getByLabel("New password", { exact: true }).fill(password);
    await other.getByLabel("Confirm Password", { exact: true }).fill(password);
    await other.getByRole("button", { name: "Save new password" }).click();
    await other.getByRole("button", { name: "Continue to Pathfinder" }).click();
    await expect(other.getByRole("link", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Dashboard" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("link", { name: "Dashboard" })).toBeVisible();
    await other.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  } finally {
    await other.close();
  }
});
