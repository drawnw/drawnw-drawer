import { expect, test } from "@playwright/test";

test("loads drawnw-core in the core worker", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("core-version")).toHaveText(/^drawnw-core \d+\.\d+\.\d+$/);
});
