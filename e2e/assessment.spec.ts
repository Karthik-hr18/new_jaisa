import { expect, test } from "@playwright/test";

test("candidate flow -> blur -> submit -> reviewer detail shows code and blur event", async ({
  page,
}) => {
  const uniqueEmail = `e2e-${Date.now()}@example.com`;
  const submittedCode = "function twoSum(nums, target) { return [0, 1]; }";

  // 1. Start page
  await page.goto("/");
  await page.getByPlaceholder("Jane Doe").fill("E2E Candidate");
  await page.getByPlaceholder("jane@example.com").fill(uniqueEmail);
  await page.getByRole("button", { name: "Continue" }).click();

  // 2. Consent page
  await expect(page).toHaveURL(/\/consent/, { timeout: 15_000 });
  await page.getByRole("button", { name: "Enable Camera" }).click();
  await expect(page.getByText("Camera ready")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Enable Microphone" }).click();
  await expect(page.getByText("Microphone ready")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Start Assessment" }).click();

  // 3. Assessment page
  await expect(page).toHaveURL(/\/assessment/, { timeout: 25_000 });
  const fullscreenBtn = page.getByRole("button", { name: "Enter Fullscreen Mode" });
  if (await fullscreenBtn.isVisible().catch(() => false)) {
    await fullscreenBtn.click();
  }
  const editor = page.getByLabel("Code editor");
  await expect(editor).toBeEnabled({ timeout: 20_000 });
  await editor.fill(submittedCode);

  // 4. Simulate blur event
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
  });

  // 5. Submit
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page).toHaveURL(/\/submitted/, { timeout: 15_000 });
  await expect(page.getByText("Final Status: submitted")).toBeVisible();

  // 6. Open reviewer roster & detail
  await page.goto("/reviewer/sessions");
  const row = page.locator("tr", { hasText: uniqueEmail });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.getByRole("link", { name: "View" }).click();

  // 7. Assert code and blur event appear
  await expect(page).toHaveURL(/\/reviewer\/sessions\/.+/, { timeout: 25_000 });
  await expect(page.locator("pre code")).toContainText("twoSum", { timeout: 20_000 });
  await expect(page.getByText("integrity_blur")).toBeVisible();
});

test("navigating directly to /assessment without consent redirects to /consent", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      "assessment_candidate",
      JSON.stringify({ name: "Skipper", email: "skip@example.com" })
    );
    sessionStorage.removeItem("assessment_consent");
  });

  await page.goto("/assessment");
  await expect(page).toHaveURL(/\/consent/, { timeout: 15_000 });
});
