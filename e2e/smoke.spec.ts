import { expect, test } from "@playwright/test";

test("checks the new document in the core worker", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("status")).toHaveText(/エラー 0 件/);
});
