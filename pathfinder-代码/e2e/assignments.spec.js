import { test, expect, noOverflow, screenshot, studentSetup } from "./helpers";
import { jsPDF } from "jspdf";

function dateInput(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

test("@model a teacher publishes a topic and a PDF quiz, a learner submits, and the class report ranks mistakes", async ({ page, accounts, browser }) => {
  test.skip(process.env.PATHFINDER_LIVE_MODEL !== "1", "Requires a running local model");
  test.setTimeout(360000);
  await accounts.register();
  await page.getByText("I'm a Teacher").click();
  await page.getByLabel("Class Name").fill("Solar science");
  await page.getByRole("button", { name: "Create Class & Continue" }).click();
  const code = await page.getByText(/^[A-Z2-9]{6}$/).innerText();
  const student = await browser.newPage({ locale: "en-US", baseURL: new URL(page.url()).origin });
  try {
    const learner = await accounts.register(student);
    await studentSetup(student);
    await student.getByRole("link", { name: "Settings" }).click();
    await student.getByLabel("Class code", { exact: true }).fill(code);
    await student.getByRole("button", { name: "Join class" }).click();
    await expect(student.getByText("Solar science", { exact: false })).toBeVisible();
    await page.getByRole("link", { name: "Create assignment" }).click();
    const topic = page.getByLabel("Skill or topic");
    await topic.fill("The planets in the solar system");
    const generate = page.getByRole("button", { name: "Generate 3 questions" });
    const preview = page.getByRole("heading", { name: "Review the questions and answers" });
    await generate.click();
    await expect(preview).toBeVisible({ timeout: 145000 });
    await expect(page.getByRole("radio")).toHaveCount(9);
    await topic.fill("The rocky planets");
    await expect(preview).toHaveCount(0);
    await page.getByRole("button", { name: "From notes" }).click();
    const pdf = new jsPDF();
    pdf.text(["Mercury is the closest planet to the Sun.", "Venus has the hottest surface of any planet."], 10, 10);
    pdf.addPage();
    pdf.text("Jupiter is the largest planet in our solar system.", 10, 10);
    await page.locator('input[type="file"]').setInputFiles({
      name: "planets.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf.output("arraybuffer")),
    });
    await expect(page.locator("#practice-notes")).toHaveValue(/Mercury.*Jupiter/s);
    const pending = page.waitForResponse((res) => res.url().endsWith("/functions/v1/ai") &&
      res.request().method() === "POST", { timeout: 145000 });
    await generate.click();
    const response = await pending;
    expect(response.status()).toBe(200);
    const { questions } = await response.json();
    await expect(preview).toBeVisible();
    await expect(page.getByRole("button", { name: /See paragraph/ })).toHaveCount(3);
    await page.getByLabel("Assignment title").fill("Planet quiz");
    const deadline = page.getByLabel("Deadline (your local time)");
    await deadline.fill(dateInput(-1));
    const publish = page.getByRole("button", { name: "Publish to class" });
    await publish.click();
    await expect(page.getByRole("alert")).toContainText("future");
    await deadline.fill(dateInput(1));
    await publish.click();
    await expect(page.getByText("Submissions (0/1)")).toBeVisible();
    await expect(page.getByText(learner.email)).toBeVisible();
    await student.getByRole("link", { name: "Dashboard" }).click();
    await student.setViewportSize({ width: 360, height: 740 });
    await student.getByRole("link", { name: /Planet quiz/ }).click();
    const submit = student.getByRole("button", { name: "Submit assignment" });
    await expect(submit).toBeDisabled();
    await expect(student.getByRole("button", { name: /See paragraph/ })).toHaveCount(0);
    await noOverflow(student);
    for (const [i, q] of questions.entries()) {
      const value = i === 1 ? (q.answer + 1) % 3 : q.answer;
      const option = student.locator("fieldset").nth(i).getByRole("radio").nth(value);
      await option.check();
      if (i === 0) {
        await student.reload();
        await expect(option).toBeChecked();
      }
    }
    await student.route("**/rpc/submit_class_assignment", (route) => route.fulfill({
      status: 503, json: { message: "Temporary failure" },
    }), { times: 1 });
    await submit.click();
    await expect(student.getByRole("alert")).toContainText("try again");
    await expect(student.getByRole("radio", { checked: true })).toHaveCount(3);
    await submit.click();
    await expect(student.getByText(/2 of 3 correct/)).toBeVisible();
    await student.reload();
    await expect(student.getByText(/2 of 3 correct/)).toBeVisible();
    await expect(submit).toHaveCount(0);
    expect(await student.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith("pathfinder:assignment:")))).toBe(false);
    await student.getByRole("button", { name: /See paragraph/ }).first().click();
    await expect(student.locator("mark")).toHaveText(questions[0].quote);
    await noOverflow(student);
    await screenshot(student, "assignment-feedback-mobile");
    await page.getByRole("button", { name: "Refresh assignments" }).click();
    await expect(page.getByText("Submissions (1/1)")).toBeVisible();
    const top = page.locator("main ol button").first();
    await expect(top).toContainText("Question 2");
    await expect(top).toContainText("1 incorrect");
    await screenshot(page, "class-review");
    await top.click();
    await expect(page.locator("fieldset").nth(1)).toBeFocused();
    await page.setViewportSize({ width: 360, height: 740 });
    await noOverflow(page);
  } finally {
    await student.close();
  }
});
