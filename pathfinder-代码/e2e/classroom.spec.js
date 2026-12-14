import { expect, noOverflow, screenshot, seedHistory, signIn, studentSetup, test } from "./helpers";

test("teacher creates class, student joins later, invalid switch keeps membership, leaving revokes access", async ({ page, accounts, browser }) => {
  const teacher = await accounts.register();
  await page.getByText("I'm a Teacher").click();
  await page.getByLabel("Class Name").fill("Alpine Geometry");
  await page.getByRole("button", { name: "Create Class & Continue" }).click();
  await expect(page).toHaveURL(/#\/TeacherDashboard$/);
  const classCode = page.getByText(/^[A-Z2-9]{6}$/);
  await expect(classCode).toBeVisible();
  const code = await classCode.innerText();
  await page.reload();
  await expect(page.getByText("Alpine Geometry")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, teacher);
  await expect(page).toHaveURL(/#\/TeacherDashboard$/);
  const student = await browser.newPage({ locale: "en-US", baseURL: new URL(page.url()).origin });
  try {
    const learner = await accounts.register(student);
    await studentSetup(student);
    await seedHistory(accounts.admin, learner);
    await student.getByRole("link", { name: "Settings" }).click();
    const input = student.getByLabel("Class code", { exact: true });
    await input.fill("XXXXXX");
    await student.getByRole("button", { name: "Join class" }).click();
    await expect(student.getByText(/Check the six-character/)).toBeVisible();
    await input.fill(code.toLowerCase());
    await student.getByRole("button", { name: "Join class" }).click();
    await expect(student.getByText(/Alpine Geometry/)).toBeVisible();
    await student.reload();
    await expect(student.getByText(/Alpine Geometry/)).toBeVisible();
    await page.getByRole("button", { name: "Refresh class" }).click();
    await expect(page.getByText(learner.email)).toBeVisible();
    await expect(page.getByText("73%", { exact: true })).toBeVisible();
    await page.getByText(learner.email).click();
    await expect(page.getByText("Exploring triangles", { exact: true })).toBeVisible();
    await expect(page.getByText("80%").first()).toBeVisible();
    await screenshot(page, "teacher-class");
    await page.setViewportSize({ width: 360, height: 740 });
    await noOverflow(page);
    await input.fill("YYYYYY");
    await student.getByRole("button", { name: "Switch class" }).click();
    await student.getByRole("button", { name: "Confirm" }).click();
    await expect(student.getByText(/Check the six-character/)).toBeVisible();
    await expect(student.getByText(/Alpine Geometry/)).toBeVisible();
    await student.getByRole("button", { name: "Leave class" }).click();
    await student.getByRole("button", { name: "Cancel" }).click();
    await expect(student.getByText(/Alpine Geometry/)).toBeVisible();
    await student.getByRole("button", { name: "Leave class" }).click();
    await student.getByRole("button", { name: "Confirm" }).click();
    await expect(student.getByText(/studying independently/)).toBeVisible();
    await page.getByRole("button", { name: "Refresh class" }).click();
    await expect(page.getByText(learner.email)).toHaveCount(0);
  } finally {
    await student.close();
  }
});
