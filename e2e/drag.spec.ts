import { expect, type Page, test } from "@playwright/test";

const node = (page: Page, key: string) => page.locator(`.react-flow__node[data-id="${key}"]`);
const yaml = (page: Page) => page.evaluate(() => (globalThis as unknown as { __drawnw: { yaml(): string } }).__drawnw.yaml());

async function settledBox(page: Page, key: string) {
  let prev = await node(page, key).boundingBox();
  for (;;) {
    await page.waitForTimeout(100);
    const box = await node(page, key).boundingBox();
    if (box && prev && box.x === prev.x && box.y === prev.y && box.width === prev.width) return box;
    prev = box;
  }
}

/** Drags a node by its body (not the grip) so that its centre ends at (x, y). */
async function dragNode(page: Page, key: string, to: { x: number; y: number }) {
  const box = await settledBox(page, key);
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 15 });
  await expect(page.getByTestId("drop-marker")).toBeVisible();
  await page.mouse.up();
}

async function setup(page: Page, areas: number) {
  await page.goto("/");
  for (let i = 0; i < areas; i++) await page.getByTestId("part-area").click();
  const drop = (part: string) =>
    page.getByTestId(`part-${part}`).dragTo(node(page, "area:area-1"), { targetPosition: { x: 12, y: 48 } });
  await drop("router");
  await drop("router");
  await expect(node(page, "device:router-2")).toBeVisible();
}

test("dragging a device sideways changes its order, not the YAML", async ({ page }) => {
  await setup(page, 1);
  const before = await yaml(page);
  const r1 = await settledBox(page, "device:router-1");
  expect((await settledBox(page, "device:router-2")).x).toBeGreaterThan(r1.x);

  await dragNode(page, "device:router-2", { x: r1.x - 30, y: r1.y + r1.height / 2 });
  await expect.poll(async () => (await settledBox(page, "device:router-2")).x).toBeLessThan((await settledBox(page, "device:router-1")).x);
  expect(await yaml(page)).toBe(before);
});

test("dragging a device below the others puts it on a new layer", async ({ page }) => {
  await setup(page, 1);
  const r1 = await settledBox(page, "device:router-1");
  await dragNode(page, "device:router-2", { x: r1.x + r1.width / 2, y: r1.y + r1.height * 2.5 });
  await expect.poll(async () => (await settledBox(page, "device:router-2")).y).toBeGreaterThan(r1.y + r1.height);
});

test("dragging a device into another area changes its area", async ({ page }) => {
  await setup(page, 2);
  const target = await settledBox(page, "area:area-2");
  await dragNode(page, "device:router-1", { x: target.x + target.width / 2, y: target.y + target.height / 2 });
  await expect.poll(() => yaml(page)).toContain("  - id: router-1\n    area: area-2\n");
});

test("renaming a dragged device keeps its place, and undo restores both", async ({ page }) => {
  await setup(page, 1);
  const r1 = await settledBox(page, "device:router-1");
  await dragNode(page, "device:router-2", { x: r1.x + r1.width / 2, y: r1.y + r1.height * 2.5 });
  await expect.poll(async () => (await settledBox(page, "device:router-2")).y).toBeGreaterThan(r1.y + r1.height);
  const placed = await settledBox(page, "device:router-2");

  await node(page, "device:router-2").click();
  await page.getByTestId("prop-id").fill("hq-rt02");
  await page.getByTestId("prop-id").press("Enter");
  await expect(node(page, "device:hq-rt02")).toBeVisible();
  expect(await settledBox(page, "device:hq-rt02")).toEqual(placed);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(node(page, "device:router-2")).toBeVisible();
  expect(await settledBox(page, "device:router-2")).toEqual(placed);
});

test("a linked device dragged beside the other stays there, joined on the left and right", async ({ page }) => {
  await setup(page, 1);
  // Link the two routers: they go one above the other.
  await node(page, "device:router-1").hover();
  await node(page, "device:router-1").locator(".grip-right").hover();
  await page.mouse.down();
  const r2 = await settledBox(page, "device:router-2");
  await page.mouse.move(r2.x + r2.width / 2, r2.y + r2.height / 3, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  await expect.poll(async () => (await settledBox(page, "device:router-2")).y).toBeGreaterThan((await settledBox(page, "device:router-1")).y);

  const r1 = await settledBox(page, "device:router-1");
  await dragNode(page, "device:router-2", { x: r1.x + r1.width * 1.8, y: r1.y + r1.height / 2 });
  await expect.poll(async () => (await settledBox(page, "device:router-2")).y).toBe((await settledBox(page, "device:router-1")).y);
  expect((await settledBox(page, "device:router-2")).x).toBeGreaterThan(r1.x);
  await expect(node(page, "device:router-1").locator('.react-flow__handle-right[data-handleid="p:if-1"]').first()).toBeAttached();
  await expect(node(page, "device:router-2").locator('.react-flow__handle-left[data-handleid="p:if-1"]').first()).toBeAttached();
  await page.screenshot({ path: "test-results/side-by-side.png" });
});
