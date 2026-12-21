import { expect, type Page, test } from "@playwright/test";

const node = (page: Page, key: string) => page.locator(`.react-flow__node[data-id="${key}"]`);
const yaml = (page: Page) => page.evaluate(() => (globalThis as unknown as { __drawnw: { yaml(): string } }).__drawnw.yaml());

/** Drops a part into an area frame, in its top-left margin (devices may cover the centre). */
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

/** The node's box once it has stopped moving (layout and viewport fitting are asynchronous). */
async function settledBox(page: Page, key: string) {
  let prev = await node(page, key).boundingBox();
  for (;;) {
    await page.waitForTimeout(100);
    const box = await node(page, key).boundingBox();
    if (box && prev && box.x === prev.x && box.y === prev.y && box.width === prev.width) return box;
    prev = box;
  }
}

async function drawLine(page: Page, from: string, to: string, side: "top" | "right" | "bottom" | "left" = "right") {
  await settledBox(page, from);
  await node(page, from).hover();
  const grip = node(page, from).locator(`.grip-${side}`);
  await grip.hover();
  await page.mouse.down();
  const box = await settledBox(page, to);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3, { steps: 10 });
  await page.mouse.up();
}

test("place an area and two devices, connect them, and change an interface id", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  await expect(node(page, "area:area-1")).toBeVisible();

  await dropInto(page, "router", "area:area-1");
  await expect(node(page, "device:router-1")).toBeVisible();
  await dropInto(page, "l3switch", "area:area-1");
  await expect(node(page, "device:l3switch-1")).toBeVisible();

  await drawLine(page, "device:router-1", "device:l3switch-1");
  // Connected at once, without asking for interface ids.
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  expect(await yaml(page)).toContain("- { device: router-1, interface: if-1 }\n      - { device: l3switch-1, interface: if-1 }");

  await node(page, "device:router-1").click();
  await page.getByTestId("prop-if-id-0").fill("ge0");
  await page.getByTestId("prop-if-id-0").press("Enter");

  expect(await yaml(page)).toBe(
    [
      'drawnw: "0.2.1"',
      "network:",
      "  id: network",
      "",
      "areas:",
      "  - id: area-1",
      "",
      "devices:",
      "  - id: router-1",
      "    area: area-1",
      "    role: router",
      "    interfaces:",
      "      - id: ge0",
      "  - id: l3switch-1",
      "    area: area-1",
      "    role: l3switch",
      "    interfaces:",
      "      - id: if-1",
      "",
      "links:",
      "  - type: cable",
      "    endpoints:",
      "      - { device: router-1, interface: ge0 }",
      "      - { device: l3switch-1, interface: if-1 }",
      "",
    ].join("\n"),
  );
  await expect(page.getByTestId("status")).toContainText("エラー 0 件");
  // The port is labelled by the interface's name once it has one.
  await expect(node(page, "device:router-1").locator(".port-label")).toHaveText("ge0");
  await node(page, "device:router-1").click();
  await page.getByTestId("prop-if-name-0").fill("GigabitEthernet0/0");
  await page.getByTestId("prop-if-name-0").press("Enter");
  await expect(node(page, "device:router-1").locator(".port-label")).toHaveText("GigabitEthernet0/0");
  expect(await yaml(page)).toContain("      - id: ge0\n        name: GigabitEthernet0/0\n");
  await page.screenshot({ path: "test-results/edit.png" });
});

test("a ? becomes an unknown endpoint, and deleting the device removes its line", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  await dropInto(page, "router", "area:area-1");
  await page.getByTestId("part-unknown").click();
  await expect(node(page, "loose:unknown:1")).toBeVisible();

  await drawLine(page, "device:router-1", "loose:unknown:1");
  await expect(node(page, "unknown:router-1/if-1")).toBeVisible();
  await expect(node(page, "loose:unknown:1")).toHaveCount(0);
  expect(await yaml(page)).toContain("- { device: router-1, interface: if-1 }\n      - { unknown: true }");

  await node(page, "device:router-1").click();
  await page.keyboard.press("Delete");
  await expect(node(page, "device:router-1")).toHaveCount(0);
  expect(await yaml(page)).not.toContain("endpoints");
});

test("an area dropped on another is nested in it, and a × is an endpoint with no connection", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  await dropInto(page, "area", "area:area-1");
  await expect(node(page, "area:area-2")).toBeVisible();
  await dropInto(page, "l2switch", "area:area-2");
  await expect(node(page, "device:l2switch-1")).toBeVisible();
  // The inner frame is drawn inside the outer one.
  const outer = (await node(page, "area:area-1").boundingBox())!;
  const inner = (await node(page, "area:area-2").boundingBox())!;
  expect(inner.x).toBeGreaterThan(outer.x);
  expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);

  await page.getByTestId("part-none").click();
  await drawLine(page, "device:l2switch-1", "loose:none:1");
  await expect(node(page, "none:l2switch-1/if-1")).toBeVisible();
  const text = await yaml(page);
  expect(text).toContain("  - id: area-2\n    parent: area-1\n");
  expect(text).toContain("  - id: l2switch-1\n    area: area-2\n");
  expect(text).toContain("- { device: l2switch-1, interface: if-1 }\n      - { none: true }");
  await page.screenshot({ path: "test-results/nested-areas.png" });
});

test("renaming a device id updates the links", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  await dropInto(page, "router", "area:area-1");
  await dropInto(page, "router", "area:area-1");
  await drawLine(page, "device:router-1", "device:router-2");
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);

  await node(page, "device:router-1").click();
  await page.getByTestId("prop-id").fill("hq-rt01");
  await page.getByTestId("prop-id").press("Enter");
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  expect(await yaml(page)).toContain("- { device: hq-rt01, interface: if-1 }");
});

test("a line can be drawn from the grip on any side", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  await dropInto(page, "router", "area:area-1");
  await dropInto(page, "router", "area:area-1");
  await expect(node(page, "device:router-2")).toBeVisible();
  await node(page, "device:router-1").hover();
  await expect(node(page, "device:router-1").locator(".grip")).toHaveCount(4);
  await page.screenshot({ path: "test-results/grips.png" });

  const sides = ["top", "right", "bottom", "left"] as const;
  for (const [i, side] of sides.entries()) {
    await drawLine(page, "device:router-1", "device:router-2", side);
    await expect(page.locator(".react-flow__edge")).toHaveCount(i + 1);
  }
});

test("the delete button in the properties panel deletes the selected element", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  await dropInto(page, "router", "area:area-1");
  await dropInto(page, "router", "area:area-1");
  await drawLine(page, "device:router-1", "device:router-2");
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);

  // Nothing selected: the network has no delete button.
  await page.locator(".react-flow__pane").click({ position: { x: 5, y: 5 } });
  await expect(page.getByTestId("delete-selected")).toHaveCount(0);

  await page.locator(".react-flow__edge").first().click({ force: true });
  await page.screenshot({ path: "test-results/delete-button.png" });
  await page.getByTestId("delete-selected").click();
  await expect(page.locator(".react-flow__edge")).toHaveCount(0);

  await node(page, "device:router-2").click();
  await page.getByTestId("delete-selected").click();
  await expect(node(page, "device:router-2")).toHaveCount(0);

  // Not in view mode.
  await node(page, "device:router-1").click();
  await page.getByTestId("mode-view").click();
  await expect(page.getByTestId("delete-selected")).toHaveCount(0);
});

test("the grips do not cover the port names", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  // router-1 on top; router-2 below it, router-3 below router-2 and router-4 beside router-2.
  // Just below the frame still goes into it, so the target is the canvas.
  const dropAt = async (key: string, dx: number, dy: number) => {
    const canvas = (await page.getByTestId("canvas").boundingBox())!;
    const b = await settledBox(page, key);
    const at = { x: b.x + b.width / 2 + dx * b.width - canvas.x, y: b.y + b.height / 2 + dy * b.height - canvas.y };
    await page.getByTestId("part-router").dragTo(page.getByTestId("canvas"), { targetPosition: at });
  };
  await dropInto(page, "router", "area:area-1");
  await dropAt("device:router-1", 0, 1.3);
  await expect(node(page, "device:router-2")).toBeVisible();
  await dropAt("device:router-2", 0, 1.3);
  await expect(node(page, "device:router-3")).toBeVisible();
  await dropAt("device:router-2", 1.5, 0);
  await expect(node(page, "device:router-4")).toBeVisible();
  // The four are in view.
  await page.locator(".react-flow__controls-fitview").click();
  await settledBox(page, "device:router-3");
  // router-2 gets ports above, below and beside it.
  await drawLine(page, "device:router-1", "device:router-2");
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  await drawLine(page, "device:router-2", "device:router-3");
  await expect(page.locator(".react-flow__edge")).toHaveCount(2);
  await drawLine(page, "device:router-2", "device:router-4");
  await expect(page.locator(".react-flow__edge")).toHaveCount(3);
  await settledBox(page, "device:router-2");

  const n = node(page, "device:router-2");
  await n.hover();
  type Box = { x: number; y: number; width: number; height: number };
  const boxes = async (sel: string) => (await Promise.all((await n.locator(sel).all()).map((l) => l.boundingBox()))).filter((b): b is Box => b !== null);
  const labels = await boxes(".port-label");
  const grips = await boxes(".grip");
  expect(labels.length).toBeGreaterThan(0);
  expect(grips.length).toBe(4);
  const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  for (const g of grips) for (const l of labels) expect(overlap(g, l), JSON.stringify({ g, l })).toBe(false);
  // Nor the port names of the devices above and below.
  for (const other of ["device:router-1", "device:router-3", "device:router-4"]) {
    for (const l of (await Promise.all((await node(page, other).locator(".port-label").all()).map((x) => x.boundingBox()))).filter((b): b is Box => b !== null)) {
      for (const g of grips) expect(overlap(g, l), JSON.stringify({ other, g, l })).toBe(false);
    }
  }
  await page.screenshot({ path: "test-results/grips-labels.png" });
});

test("hovering a device picks out its lines and the devices they join", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("part-area").click();
  for (let i = 0; i < 3; i++) await dropInto(page, "router", "area:area-1");
  await expect(node(page, "device:router-3")).toBeVisible();
  await drawLine(page, "device:router-1", "device:router-2");
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  await node(page, "device:router-3").click();
  await page.mouse.move(0, 0);

  await node(page, "device:router-1").hover();
  await expect(node(page, "device:router-2")).toHaveClass(/linked/);
  await expect(node(page, "device:router-3")).not.toHaveClass(/linked/);
  // The area's border steps back, so it is not taken for a link.
  await expect(node(page, "area:area-1")).toHaveClass(/dimmed/);
  // router-3 is selected but has no lines: nothing is picked out once the mouse leaves.
  await page.mouse.move(0, 0);
  await expect(node(page, "device:router-2")).not.toHaveClass(/linked/);
  await expect(node(page, "area:area-1")).not.toHaveClass(/dimmed/);
});
