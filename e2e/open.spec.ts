import { expect, test } from "@playwright/test";
import { join } from "node:path";

const CORE = process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../drawnw-core");
const FIXTURES = join(CORE, "crates/drawnw-check/tests/fixtures");

test("opens a drawnw file and draws its areas and devices", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(join(FIXTURES, "valid/reference_example.yaml"));

  await expect(page.getByTestId("network-name")).toHaveText("サンプル社ネットワーク");
  for (const text of ["本社", "本社 1F", "本社 3F", "大阪支社", "hq-rt01", "hq-core01", "br-rt01", "インターネット"]) {
    await expect(page.locator(".react-flow__node").getByText(text, { exact: true })).toBeVisible();
  }
  // Floors are drawn inside the building.
  const hq = (await page.locator('.react-flow__node[data-id="area:hq"]').boundingBox())!;
  for (const floor of ["area:hq-1f", "area:hq-3f"]) {
    const b = (await page.locator(`.react-flow__node[data-id="${floor}"]`).boundingBox())!;
    expect(b.x >= hq.x && b.y >= hq.y && b.x + b.width <= hq.x + hq.width && b.y + b.height <= hq.y + hq.height, floor).toBe(true);
  }
  await expect(page.locator('.react-flow__node[data-id="none:hq-floor01/port23"]')).toHaveText("×");
  await expect(page.locator(".react-flow__edge")).toHaveCount(7);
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

test("port names do not overlap, however long and however many", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(join(import.meta.dirname, "fixtures/long-names.yaml"));
  const core = page.locator('.react-flow__node[data-id="device:core1"]');
  await expect(core.locator(".port-label")).toHaveCount(7);
  await page.waitForTimeout(500);
  type Box = { x: number; y: number; width: number; height: number };
  const boxes = (await Promise.all((await page.locator(".react-flow__node .port-label").all()).map((l) => l.boundingBox()))).filter((b): b is Box => b !== null);
  const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i]!, boxes[j]!), JSON.stringify([boxes[i], boxes[j]])).toBe(false);
  await page.screenshot({ path: "test-results/long-names.png" });
});

test("reports a file that uses YAML anchors and aliases (spec ADR-0006)", async ({ page }) => {
  await page.goto("/");
  const text = 'drawnw: "0.4.0"\nnetwork: &n { id: t }\n';
  await page.getByTestId("open-input").setInputFiles({ name: "anchors.yaml", mimeType: "text/yaml", buffer: Buffer.from(text) });
  await expect(page.getByTestId("notice")).toContainText("anchors.yaml を読み込めません");
  // The message is in the browser's language (English here).
  await expect(page.getByTestId("notice")).toContainText("anchors (&) and aliases (*) cannot be used");
});
