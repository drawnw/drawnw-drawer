import { expect, type Page, test } from "@playwright/test";
import { join } from "node:path";

const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../drawnw-core"), "crates/drawnw-check/tests/fixtures");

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

/**
 * Drops a part into an area at the right end of its last row (where a new device is added to a
 * row): a part goes where it is dropped.
 */
async function dropInto(page: Page, part: string, area: string) {
  const frame = await settledBox(page, area);
  let y = 48;
  for (const d of await page.locator(".react-flow__node-device").all()) {
    const b = await d.boundingBox();
    if (b && b.x >= frame.x && b.x + b.width <= frame.x + frame.width && b.y >= frame.y && b.y + b.height <= frame.y + frame.height) {
      y = Math.max(y, b.y + b.height / 2 - frame.y);
    }
  }
  // Onto the canvas at that point: the area there may be covered by a device.
  const canvas = (await page.getByTestId("canvas").boundingBox())!;
  await page.getByTestId(`part-${part}`).dragTo(page.getByTestId("canvas"), {
    targetPosition: { x: frame.x + frame.width - 12 - canvas.x, y: frame.y + y - canvas.y },
  });
}

async function setup(page: Page, areas: number) {
  await page.goto("/");
  for (let i = 0; i < areas; i++) await page.getByTestId("part-area").click();
  // router-2 at the right end of router-1's row.
  await dropInto(page, "router", "area:area-1");
  await expect(node(page, "device:router-1")).toBeVisible();
  await settledBox(page, "device:router-1");
  await dropInto(page, "router", "area:area-1");
  await expect(node(page, "device:router-2")).toBeVisible();
}

test("dragging a device sideways changes its column, not the YAML", async ({ page }) => {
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

test("dragging a device below the others puts it on a new row", async ({ page }) => {
  await setup(page, 1);
  const r1 = await settledBox(page, "device:router-1");
  const area = await settledBox(page, "area:area-1");
  // In the padding at the bottom of the area: a new row, marked by a horizontal bar below router-1.
  const marker = await dragNode(page, "device:router-2", { x: r1.x + r1.width / 2, y: area.y + area.height - 8 });
  expect(marker.width).toBeGreaterThan(marker.height);
  expect(marker.y).toBeGreaterThan(r1.y + r1.height);
  await expect.poll(async () => (await settledBox(page, "device:router-2")).y).toBeGreaterThan(r1.y + r1.height);
});

test("dragging a device out of every area takes it out of its area", async ({ page }) => {
  await setup(page, 1);
  const area = await settledBox(page, "area:area-1");
  await dragNode(page, "device:router-2", { x: area.x + area.width + 200, y: area.y + area.height / 2 });
  await expect(node(page, "frame:unassigned")).toBeVisible();
  await expect.poll(() => yaml(page)).toContain("  - id: router-2\n    role: router\n");
  expect(await yaml(page)).not.toMatch(/id: router-2\n(\s+\w+: .*\n)*?\s+area:/);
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
  const area = await settledBox(page, "area:area-1");
  await dragNode(page, "device:router-2", { x: r1.x + r1.width / 2, y: area.y + area.height - 8 });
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

test("drawing a line moves nothing: side by side, joined on the left and right; dragged below, on the top and bottom", async ({ page }) => {
  await setup(page, 1);
  const r1 = await settledBox(page, "device:router-1");
  const r2 = await settledBox(page, "device:router-2");
  expect(r2.y).toBe(r1.y);
  await node(page, "device:router-1").hover();
  await node(page, "device:router-1").locator(".grip-right").hover();
  await page.mouse.down();
  await page.mouse.move(r2.x + r2.width / 2, r2.y + r2.height / 3, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  // The routers stay side by side, joined on the sides facing each other.
  await expect(node(page, "device:router-1").locator('.react-flow__handle-right[data-handleid="p:if-1"]').first()).toBeAttached();
  await expect(node(page, "device:router-2").locator('.react-flow__handle-left[data-handleid="p:if-1"]').first()).toBeAttached();
  expect((await settledBox(page, "device:router-2")).y).toBe((await settledBox(page, "device:router-1")).y);
  expect((await settledBox(page, "device:router-2")).x).toBeGreaterThan((await settledBox(page, "device:router-1")).x);
  await page.screenshot({ path: "test-results/side-by-side.png" });

  // Dragged below: joined on the bottom and the top.
  const now = await settledBox(page, "device:router-1");
  await dragNode(page, "device:router-2", { x: now.x + now.width / 2, y: now.y + now.height * 2.5 });
  await expect.poll(async () => (await settledBox(page, "device:router-2")).y).toBeGreaterThan((await settledBox(page, "device:router-1")).y);
  await expect(node(page, "device:router-1").locator('.react-flow__handle-bottom[data-handleid="p:if-1"]').first()).toBeAttached();
  await expect(node(page, "device:router-2").locator('.react-flow__handle-top[data-handleid="p:if-1"]').first()).toBeAttached();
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

test("a part dragged from the parts list shows where it goes; just below a frame, it goes in a new row there", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  await page.getByTestId("part-router").dragTo(node(page, "area:area-1"), { targetPosition: { x: 12, y: 48 } });
  await expect(node(page, "device:router-1")).toBeVisible();
  const r1 = await settledBox(page, "device:router-1");
  const area = await settledBox(page, "area:area-1");

  // 40px below router-1: below the frame's bottom edge too.
  const at = { x: r1.x + r1.width / 2, y: r1.y + r1.height + 40 };
  expect(at.y).toBeGreaterThan(area.y + area.height);
  // A browser drag: the first move starts it, the next ones are over the canvas.
  await page.getByTestId("part-none").hover();
  await page.mouse.down();
  for (const dy of [-20, -10, 0]) await page.mouse.move(at.x, at.y + dy);
  // A horizontal bar (a new row) and the frame it goes into.
  await expect(page.getByTestId("drop-marker")).toBeVisible();
  const marker = (await page.getByTestId("drop-marker").boundingBox())!;
  expect(marker.width).toBeGreaterThan(marker.height);
  await expect(page.getByTestId("drop-frame")).toBeVisible();
  await page.screenshot({ path: "test-results/part-drop-preview.png" });
  await page.mouse.up();

  await expect(page.getByTestId("drop-marker")).toHaveCount(0);
  await expect(node(page, "loose:none:1")).toBeVisible();
  const placed = await settledBox(page, "area:area-1");
  const x = await settledBox(page, "loose:none:1");
  // In area-1, below router-1; the view did not move.
  expect(x.y).toBeGreaterThan(r1.y + r1.height);
  expect(x.y + x.height).toBeLessThan(placed.y + placed.height);
  expect(placed.x).toBe(area.x);
  expect(placed.y).toBe(area.y);
});

test("an area dragged below another goes on a new row there", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  await page.getByTestId("part-area").click();
  const a1 = await settledBox(page, "area:area-1");
  const a2 = await settledBox(page, "area:area-2");
  expect(a2.y).toBe(a1.y);

  // Grabbed by its top left corner, its corner put below area-1.
  await page.mouse.move(a2.x + 8, a2.y + 8);
  await page.mouse.down();
  await page.mouse.move(a1.x + 8, a1.y + a1.height + 40, { steps: 15 });
  const marker = (await page.getByTestId("drop-marker").boundingBox())!;
  expect(marker.width).toBeGreaterThan(marker.height);
  await page.mouse.up();

  await expect.poll(async () => (await settledBox(page, "area:area-2")).y).toBeGreaterThanOrEqual((await settledBox(page, "area:area-1")).y + a1.height);
  // Still at the top (no parent), and the YAML is otherwise unchanged.
  expect(await yaml(page)).not.toContain("parent:");
  await page.screenshot({ path: "test-results/areas-stacked.png" });
});

test("a device dropped at the right edge inside its frame goes in a new column there, the frame outlined", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(join(FIXTURES, "valid/reference_example.yaml"));
  await expect(node(page, "device:hq-floor01")).toBeVisible();
  await page.locator(".react-flow__controls-fitview").click();
  const box = await settledBox(page, "device:hq-floor01");
  const frame = await settledBox(page, "area:hq-3f");
  const before = await yaml(page);

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // Its centre in the padding at the right edge of the frame.
  await page.mouse.move(frame.x + frame.width - 8, box.y + box.height / 2, { steps: 15 });
  await expect(page.getByTestId("drop-frame")).toBeVisible();
  const outline = (await page.getByTestId("drop-frame").boundingBox())!;
  expect(Math.abs(outline.x - frame.x)).toBeLessThan(4);
  expect(Math.abs(outline.width - frame.width)).toBeLessThan(4);
  // The bar and the shadow inside the frame, at its right edge (it grows when dropped).
  const bar = (await page.getByTestId("drop-marker").boundingBox())!;
  const shadow = (await page.getByTestId("drop-ghost").boundingBox())!;
  expect(bar.x + bar.width).toBeLessThanOrEqual(shadow.x);
  expect(shadow.x + shadow.width).toBeLessThanOrEqual(frame.x + frame.width);
  await page.mouse.up();
  await expect(page.getByTestId("drop-ghost")).toHaveCount(0);

  // Still in the 3F area, now right of everything there.
  await expect.poll(async () => {
    const f = await settledBox(page, "area:hq-3f");
    const b = await settledBox(page, "device:hq-floor01");
    const others = await Promise.all(["unknown:hq-floor01/port24", "none:hq-floor01/port23"].map((k) => settledBox(page, k)));
    return b.x + b.width <= f.x + f.width && others.every((o) => b.x > o.x);
  }).toBe(true);
  expect(await yaml(page)).toBe(before);
});
