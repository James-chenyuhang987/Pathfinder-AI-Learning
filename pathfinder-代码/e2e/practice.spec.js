import { jsPDF } from "jspdf";
import { test, expect, dataOrThrow, noOverflow, screenshot, seedHistory, studentSetup } from "./helpers";

const notes = [
  "Mercury is the closest planet to the Sun.",
  "Venus has the hottest surface of any planet.",
  "Jupiter is the largest planet in our solar system.",
];

async function ask(page, button, action) {
  const pending = page.waitForResponse((res) => res.url().endsWith("/functions/v1/ai") &&
    res.request().method() === "POST" && res.request().postDataJSON().action === action, { timeout: 145000 });
  await button.click();
  const response = await pending;
  const result = await response.json();
  expect(response.status(), JSON.stringify(result)).toBe(200);
  return { result, input: response.request().postDataJSON() };
}

test("PDF import appends editable text locally and preserves notes if extraction fails", async ({ page, accounts }) => {
  await accounts.register();
  await studentSetup(page);
  await page.goto("/#/Practice");
  const input = page.locator("#practice-notes");
  const file = page.locator('input[type=file]');
  const useFile = (buffer) => file.setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer });
  const requests = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/functions/v1/ai")) requests.push(req.url());
  });
  await input.fill("Planets");
  const pdf = new jsPDF();
  await useFile(Buffer.from(pdf.output("arraybuffer")));
  await expect(page.getByRole("alert")).toContainText("No text found");
  await expect(input).toHaveValue("Planets");
  pdf.text(notes[0], 10, 10);
  pdf.addPage();
  pdf.text(notes.slice(1), 10, 10);
  await useFile(Buffer.from(pdf.output("arraybuffer")));
  await expect(input).toHaveValue(["Planets", ...notes].join("\n"));
  await expect(page.getByRole("button", { name: "Generate 3 questions" })).toBeEnabled();
  await useFile(Buffer.from("not a PDF"));
  await expect(page.getByRole("alert")).toContainText("could not be read");
  await expect(input).toHaveValue(["Planets", ...notes].join("\n"));
  await input.fill("a".repeat(12001));
  await expect(page.getByText(/Trim your notes/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Generate 3 questions" })).toBeDisabled();
  expect(requests).toEqual([]);
});

test("@model notes generate three sourced questions, with usable return links on mobile", async ({ page, accounts }) => {
  test.skip(process.env.PATHFINDER_LIVE_MODEL !== "1", "Requires a running local model");
  test.setTimeout(180000);
  await accounts.register();
  await studentSetup(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.locator("main").getByRole("link", { name: /Notes practice/ }).click();
  const input = page.locator("#practice-notes");
  const generate = page.getByRole("button", { name: "Generate 3 questions" });
  await input.fill("too short");
  await expect(generate).toBeDisabled();
  await input.fill(notes.join("\n"));
  const { result } = await ask(page, generate, "generate_practice");
  expect(result.paragraphs).toEqual(notes);
  expect(result.questions).toHaveLength(3);
  const links = page.getByRole("button", { name: /See paragraph/ });
  const check = page.getByRole("button", { name: "Check answers" });
  await expect(links).toHaveCount(0);
  await expect(check).toBeDisabled();
  for (const [index, question] of result.questions.entries()) {
    const source = notes[question.paragraph - 1];
    expect(source).toContain(question.quote);
    expect(question.choices).toHaveLength(3);
    await page.locator("fieldset:has(input[type=radio])").nth(index).getByRole("radio").nth(question.answer).check();
  }
  await check.click();
  await expect(page.getByText("3 of 3 correct")).toBeVisible();
  for (const [index, question] of result.questions.entries()) {
    await links.nth(index).click();
    const paragraph = page.locator('[data-paragraph="' + question.paragraph + '"]');
    await expect(paragraph).toBeFocused();
    await expect(paragraph.locator("mark")).toHaveText(question.quote);
    if (!index) await screenshot(page, "notes-source-mobile");
    await page.getByRole("button", { name: "Back to question" }).click();
    await expect(links.nth(index)).toBeFocused();
  }
  await noOverflow(page);
  await page.getByRole("button", { name: "Try these again" }).click();
  await expect(check).toBeDisabled();
  await input.fill("edited");
  await expect(page.getByRole("radio")).toHaveCount(0);
});

test("@model Chinese notes can be retried after a failed request and quotations remain in the original language", async ({ page, accounts }) => {
  test.skip(process.env.PATHFINDER_LIVE_MODEL !== "1", "Requires a running local model");
  test.setTimeout(180000);
  await accounts.register();
  await studentSetup(page);
  await page.goto("/#/Settings");
  await page.getByRole("button", { name: /简体中文/ }).click();
  await page.getByRole("link", { name: "讲义练习" }).click();
  const source = "水星是距离太阳最近的行星。\n金星是太阳系中表面温度最高的行星。\n木星是太阳系中体积最大的行星。";
  const input = page.locator("#practice-notes");
  await input.fill(source);
  const generate = page.getByRole("button", { name: "生成 3 道练习" });
  await page.route("**/functions/v1/ai", (route) =>
    route.fulfill({ status: 503, json: { error: "Offline" } }), { times: 1 });
  await generate.click();
  await expect(page.getByRole("alert")).toContainText("重试");
  await expect(input).toHaveValue(source);
  const { result } = await ask(page, generate, "generate_practice");
  for (const [i, q] of result.questions.entries()) {
    expect(q.prompt).toMatch(/\p{Script=Han}/u);
    expect(source.split("\n")[q.paragraph - 1]).toContain(q.quote);
    await page.locator("fieldset:has(input[type=radio])").nth(i).getByRole("radio").nth((q.answer + 1) % 3).check();
  }
  await page.getByRole("button", { name: "核对答案" }).click();
  await expect(page.getByText("共 3 题，答对 0 题")).toBeVisible();
  await page.getByRole("button", { name: /查看原文第/ }).last().click();
  await expect(page.locator("mark")).toHaveText(result.questions[2].quote);
  await screenshot(page, "notes-chinese");
});

test("@model two lesson hints follow the current work and a corrected mistake leads to a new question", async ({ page, accounts }) => {
  test.skip(process.env.PATHFINDER_LIVE_MODEL !== "1", "Requires a running local model");
  test.setTimeout(610000);
  const student = await accounts.register();
  await studentSetup(page);
  const { first } = await seedHistory(accounts.admin, student, 1);
  const group = (n) => Array.from({ length: n }, (_, i) => (i + 1) + ". What is 27 + " + (18 + i) + "?").join("\n");
  const content = ["### Group 1: Basic Minimum Questions", group(10),
    "### Group 2: Advanced Sprint Questions", group(5), "## 4. Answer Submission Format", "DR/Basic: 1___"].join("\n\n");
  dataOrThrow(await accounts.admin.from("check_in_records").update({ content, status: "pending_answers" }).eq("id", first.id));
  dataOrThrow(await accounts.admin.from("error_book_entries").update({
    original_question: "How many sides does a triangle have?",
  }).eq("owner_id", student.id));
  await page.goto("/#/DailyCheckIn?record_id=" + first.id);
  await page.getByRole("button", { name: /Answer Questions/ }).first().click();
  const steps = page.locator('textarea[name="basic_1"]');
  await steps.fill("I added 20 and 10 to get 30.");
  const hint = page.getByRole("button", { name: "Give me a hint" }).first();
  const firstHint = await ask(page, hint, "question_hint");
  expect(firstHint.input.steps).toBe(await steps.inputValue());
  expect(firstHint.input.question_id).toBe("basic_1");
  expect(firstHint.result.hint).toMatch(/\?$/);
  expect(firstHint.result.hint).not.toContain("45");
  await steps.fill("I now have 30 and 15.");
  const next = await ask(page, page.getByRole("button", { name: "Hint for the next step" }), "question_hint");
  expect(next.input.previous).toBe(firstHint.result.hint);
  expect(next.input.steps).toBe(await steps.inputValue());
  expect(next.result.hint).not.toBe(firstHint.result.hint);
  expect(next.result.hint).not.toContain("45");
  await expect(page.getByText(next.result.hint, { exact: true })).toBeVisible();
  await screenshot(page, "guided-lesson");
  await page.getByRole("link", { name: "Error Book" }).click();
  const entry = page.locator("li[data-entry-id]").first();
  const correction = entry.getByRole("textbox");
  await correction.fill("A triangle has two edges I can see.");
  const mistake = await ask(page, hint, "question_hint");
  expect(mistake.input.error_id).toBe(await entry.getAttribute("data-entry-id"));
  expect(mistake.input.steps).toBe(await correction.inputValue());
  await correction.fill("3");
  await entry.locator("summary").click();
  const { result } = await ask(page, entry.getByRole("button", { name: "Try a similar question" }), "question_variant");
  expect(result.questions).toHaveLength(1);
  const [variant] = result.questions;
  expect(variant.prompt).not.toBe("How many sides does a triangle have?");
  expect(variant.prompt.toLowerCase()).toMatch(/triang|sides|edges|vertices|angle|polygon/);
  await entry.getByRole("radio").nth(variant.answer).check();
  await entry.getByRole("button", { name: "Check answers" }).click();
  await expect(entry.getByText("1 of 1 correct")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 });
  await noOverflow(page);
  await screenshot(page, "corrected-variant-mobile");
});
