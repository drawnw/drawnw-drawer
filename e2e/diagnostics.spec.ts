import { expect, type Page, test } from "@playwright/test";
import { join } from "node:path";

const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../drawnw-core"), "crates/drawnw-check/tests/fixtures");
const node = (page: Page, key: string) => page.locator(`.react-flow__node[data-id="${key}"]`);
const yaml = (page: Page) => page.evaluate(() => (globalThis as unknown as { __drawnw: { yaml(): string } }).__drawnw.yaml());

test("marks the element of an error and focuses it from the problems list", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(join(FIXTURES, "invalid/R-1_skips_R-7_when_area_unknown.yaml"));
  // d refers to an area that does not exist: it is drawn in the unassigned frame, marked red.
  await expect(node(page, "device:d")).toHaveClass(/diag-error/);
  await expect(node(page, "area:hq")).not.toHaveClass(/diag-/);
  await expect(page.getByTestId("status")).toContainText("エラー 1 件");

  await page.getByTestId("problems-toggle").click();
  await page.getByTestId("problem").first().click();
  await expect(page.getByTestId("prop-id")).toHaveValue("d");
});

test("draws a segment region when it is checked in the legend", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(join(FIXTURES, "valid/reference_example.yaml"));
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  await expect(page.getByTestId("segment-region-hq-staff")).toHaveCount(0);
  await page.getByTestId("legend-hq-staff").check();
  await expect(page.getByTestId("segment-region-hq-staff")).toHaveCount(1);
  await page.getByTestId("legend-hq-guest").check();
  await page.getByTestId("problems-toggle").click();
  await page.screenshot({ path: "test-results/segments.png" });
  await page.getByTestId("legend-hq-guest").uncheck();
  await page.getByTestId("legend-hq-staff").uncheck();
  await expect(page.getByTestId("segment-region-hq-staff")).toHaveCount(0);
});

test("creates a circuit from a carrier link", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-router").click();
  await page.getByTestId("part-cloud").click();

  const grip = node(page, "device:router-1").locator(".grip-right");
  await node(page, "device:router-1").hover();
  await grip.hover();
  await page.mouse.down();
  const box = (await node(page, "cloud:cloud-1").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);

  await page.locator(".react-flow__edge").first().click({ force: true });
  // A line is drawn as a cable; its type is changed in its properties.
  await page.getByTestId("prop-link-type").click();
  await page.getByRole("option", { name: "回線 (carrier)" }).click();
  await page.getByTestId("new-circuit").click();
  await expect(page.getByTestId("tab-circuits")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("circuit-0")).toContainText("circuit-1");
  expect(await yaml(page)).toContain("    circuit: circuit-1\n");
  expect(await yaml(page)).toContain("circuits:\n  - id: circuit-1\n");
});
