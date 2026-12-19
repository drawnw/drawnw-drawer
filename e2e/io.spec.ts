import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../drawnw-core"), "crates/drawnw-check/tests/fixtures");
const REFERENCE = join(FIXTURES, "valid/reference_example.yaml");
const node = (page: Page, key: string) => page.locator(`.react-flow__node[data-id="${key}"]`);

async function exportAll(page: Page) {
  const downloads: { name: string; text: string }[] = [];
  page.on("download", async (d) => {
    const path = await d.path();
    downloads.push({ name: d.suggestedFilename(), text: readFileSync(path, "utf8") });
  });
  return downloads;
}

test("writes the opened file as it is while unchanged, with the layout file", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(REFERENCE);
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  const downloads = await exportAll(page);
  await page.getByTestId("export").click();
  await expect.poll(() => downloads.length).toBe(2);
  expect(downloads.map((d) => d.name).sort()).toEqual(["reference_example.drawnw-layout.json", "reference_example.yaml"]);
  expect(downloads.find((d) => d.name.endsWith(".yaml"))!.text).toBe(readFileSync(REFERENCE, "utf8"));
  expect(JSON.parse(downloads.find((d) => d.name.endsWith(".json"))!.text)).toMatchObject({ drawnwLayout: "0.2" });
});

test("asks before writing a changed file whose comments would be lost", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(REFERENCE);
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  await page.getByTestId("prop-network-name").fill("変更後");
  await page.getByTestId("prop-network-name").press("Enter");
  const downloads = await exportAll(page);

  await page.getByTestId("export").click();
  await page.getByTestId("export-cancel").click();
  await page.waitForTimeout(300);
  expect(downloads).toHaveLength(0);

  await page.getByTestId("export").click();
  await page.getByTestId("export-confirm").click();
  await expect.poll(() => downloads.length).toBe(2);
  const yaml = downloads.find((d) => d.name.endsWith(".yaml"))!.text;
  expect(yaml).toContain("name: 変更後");
  expect(yaml).not.toContain("#");
});

test("undo and redo with the keyboard", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  await expect(node(page, "area:area-1")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(node(page, "area:area-1")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(node(page, "area:area-1")).toBeVisible();
});

test("view mode hides editing", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(REFERENCE);
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  await page.getByTestId("mode-view").click();
  await expect(page.getByTestId("part-area")).toHaveCount(0);
  await expect(page.getByTestId("linktype-cable")).toHaveCount(0);
  await expect(page.locator(".grip")).toHaveCount(0);
  await node(page, "device:hq-rt01").click();
  await expect(page.getByTestId("prop-id")).toHaveAttribute("readonly", "");
  await page.keyboard.press("Delete");
  await expect(node(page, "device:hq-rt01")).toBeVisible();
});

test("the YAML tab shows the text with check results underlined", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(join(FIXTURES, "invalid/R-1_unknown_area.yaml"));
  await expect(page.getByTestId("status")).toContainText("エラー 1 件");
  await page.getByTestId("view-yaml").click();
  await expect(page.getByTestId("yaml-view").locator(".view-lines")).toContainText("drawnw:");
  await expect(page.getByTestId("yaml-view").locator(".squiggly-error")).toHaveCount(1);
  await page.getByTestId("problems-toggle").click();
  await page.screenshot({ path: "test-results/yaml.png" });
});
