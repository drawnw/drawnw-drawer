import { expect, test } from "@playwright/test";
import { join } from "node:path";

const CORE = process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../drawnw-core");
const FIXTURES = join(CORE, "crates/drawnw-check/tests/fixtures");

test("opens a drawnw file and draws its sites and devices", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(join(FIXTURES, "valid/reference_example.yaml"));

  await expect(page.getByTestId("network-name")).toHaveText("サンプル社ネットワーク");
  for (const text of ["本社", "大阪支社", "hq-rt01", "hq-core01", "br-rt01", "インターネット"]) {
    await expect(page.locator(".react-flow__node").getByText(text, { exact: true })).toBeVisible();
  }
  await expect(page.locator(".react-flow__edge")).toHaveCount(6);
  await expect(page.getByTestId("link-label").getByText("HQ-0001", { exact: true })).toBeVisible();
  // reference_example has no errors (warnings may appear).
  await expect(page.getByTestId("status")).toContainText("エラー 0 件");
  await page.screenshot({ path: "test-results/reference_example.png" });
});

test("reports a file that is not valid YAML", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles({ name: "bad.yaml", mimeType: "text/yaml", buffer: Buffer.from("a: 1\na: 2\n") });
  await expect(page.getByTestId("notice")).toContainText("bad.yaml を読み込めません");
});
