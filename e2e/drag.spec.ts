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

/** Drags a node by its body (not the grip) so that its centre ends at (x, y). Returns the drop marker's box. */
async function dragNode(page: Page, key: string, to: { x: number; y: number }) {
  const box = await settledBox(page, key);
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 15 });
  await expect(page.getByTestId("drop-marker")).toBeVisible();
  const marker = (await page.getByTestId("drop-marker").boundingBox())!;
  await page.mouse.up();
  return marker;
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

  // A place on the row is marked by a vertical bar left of router-1.
  const marker = await dragNode(page, "device:router-2", { x: r1.x - 30, y: r1.y + r1.height / 2 });
  expect(marker.height).toBeGreaterThan(marker.width);
  expect(marker.x).toBeLessThan(r1.x);
  await expect.poll(async () => (await settledBox(page, "device:router-2")).x).toBeLessThan((await settledBox(page, "device:router-1")).x);
  expect(await yaml(page)).toBe(before);
});

test("dragging a device below the others puts it on a new layer", async ({ page }) => {
  await setup(page, 1);
  const r1 = await settledBox(page, "device:router-1");
  // A new row is marked by a horizontal bar below router-1.
  const marker = await dragNode(page, "device:router-2", { x: r1.x + r1.width / 2, y: r1.y + r1.height * 2.5 });
  expect(marker.width).toBeGreaterThan(marker.height);
  expect(marker.y).toBeGreaterThan(r1.y + r1.height);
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

test("dragging an area into another area changes its parent, and out of every area removes it", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  await page.getByTestId("part-area").click();
  await page.getByTestId("part-area").dragTo(node(page, "area:area-1"), { targetPosition: { x: 12, y: 48 } });
  await expect(node(page, "area:area-3")).toBeVisible();
  await expect.poll(() => yaml(page)).toContain("  - id: area-3\n    parent: area-1\n");

  // Grabbed by its top left corner; the frame under the pointer takes it.
  const grab = async (key: string, to: { x: number; y: number }) => {
    const box = await settledBox(page, key);
    await page.mouse.move(box.x + 8, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 15 });
  };
  const target = await settledBox(page, "area:area-2");
  await grab("area:area-3", { x: target.x + target.width / 2, y: target.y + target.height / 2 });
  await expect(page.getByTestId("drop-frame")).toBeVisible();
  await page.screenshot({ path: "test-results/drop-frame.png" });
  await page.mouse.up();
  await expect.poll(() => yaml(page)).toContain("  - id: area-3\n    parent: area-2\n");
  const outer = await settledBox(page, "area:area-2");
  const inner = await settledBox(page, "area:area-3");
  expect(inner.x).toBeGreaterThan(outer.x);
  expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);

  const pane = (await page.locator(".react-flow").boundingBox())!;
  await grab("area:area-3", { x: pane.x + pane.width - 20, y: pane.y + pane.height - 20 });
  await page.mouse.up();
  await expect.poll(() => yaml(page)).not.toContain("parent:");
});

test("a dropped ? or × is lined up in the area it is dropped in, and can be dragged like a device", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  await page.getByTestId("part-area").click();
  const into = (part: string, key: string, x: number, y = 48) =>
    page.getByTestId(`part-${part}`).dragTo(node(page, key), { targetPosition: { x, y } });
  await into("router", "area:area-1", 12);
  await expect(node(page, "device:router-1")).toBeVisible();

  // Dropped right of the router, in area-1: on its row, inside the frame.
  const r1 = await settledBox(page, "device:router-1");
  const canvas = (await page.getByTestId("canvas").boundingBox())!;
  await page.getByTestId("part-unknown").dragTo(page.getByTestId("canvas"), {
    targetPosition: { x: r1.x + r1.width + 40 - canvas.x, y: r1.y + r1.height / 2 - canvas.y },
  });
  await expect(node(page, "loose:unknown:1")).toBeVisible();
  const area = await settledBox(page, "area:area-1");
  const q = await settledBox(page, "loose:unknown:1");
  const router = await settledBox(page, "device:router-1");
  expect(q.x).toBeGreaterThan(router.x + router.width);
  expect(Math.abs(q.y + q.height / 2 - (router.y + router.height / 2))).toBeLessThan(4);
  expect(q.x + q.width).toBeLessThanOrEqual(area.x + area.width);
  // Nothing is saved for it.
  expect(await yaml(page)).not.toContain("unknown");

  // Dragged into area-2 like a device.
  const target = await settledBox(page, "area:area-2");
  await dragNode(page, "loose:unknown:1", { x: target.x + target.width / 2, y: target.y + target.height / 2 });
  await expect(page.getByTestId("drop-frame")).toHaveCount(0);
  await expect.poll(async () => {
    const a2 = await settledBox(page, "area:area-2");
    const b = await settledBox(page, "loose:unknown:1");
    return b.x > a2.x && b.x + b.width < a2.x + a2.width && b.y > a2.y && b.y + b.height < a2.y + a2.height;
  }).toBe(true);
  await page.screenshot({ path: "test-results/loose-placeholders.png" });
});

test("a ? or × added by a click is brought into view", async ({ page }) => {
  await page.goto("/");
  for (let i = 0; i < 4; i++) await page.getByTestId("part-area").click();
  const canvas = (await page.getByTestId("canvas").boundingBox())!;
  for (let i = 1; i <= 3; i++) {
    await page.getByTestId("part-none").click();
    await expect(node(page, `loose:none:${i}`)).toBeVisible();
    await expect.poll(async () => {
      const b = await settledBox(page, `loose:none:${i}`);
      return b.x >= canvas.x && b.x + b.width <= canvas.x + canvas.width && b.y >= canvas.y && b.y + b.height <= canvas.y + canvas.height;
    }).toBe(true);
  }
});
