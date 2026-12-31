import { expect, type Page, test } from "@playwright/test";
import { join } from "node:path";

// BUS図の題材: the L2 switch is in both segments with no address.
const BUS = join(import.meta.dirname, "fixtures/bus.yaml");
const node = (page: Page, key: string) => page.locator(`.react-flow__node[data-id="${key}"]`);
const taps = (page: Page) => page.locator(".react-flow__edge-tap");

/** The files that would be written now (window.__drawnw). */
const files = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drawnw: { files(): Promise<{ path: string; text: string }[]> } }).__drawnw.files());
/** The drawnw file as it would be written now. */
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

async function openBusView(page: Page) {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(BUS);
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  // The BUS図 tab has no view yet: it offers to add one.
  await page.getByTestId("view-bus").click();
  await page.getByTestId("no-views-add-bus").click();
  await expect(node(page, "segment:hq-staff")).toBeVisible();
}

test("a bus view draws the segments as buses, the devices with an address on them with their areas, and host addresses", async ({ page }) => {
  await openBusView(page);
  // It is listed in the BUS図 tab, the first view (a diagram) in the ダイアグラム図 tab.
  await expect(page.getByTestId("view-bus")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[role="tab"][data-testid^="view-tab-"]')).toHaveCount(1);
  await expect(node(page, "segment:hq-guest")).toBeVisible();
  // In both segments with no address: not drawn. No links.
  await expect(node(page, "device:hq-sv01")).toBeVisible();
  await expect(node(page, "device:hq-floor01")).toHaveCount(0);
  await expect(page.locator(".react-flow__edge-link")).toHaveCount(0);
  await expect(taps(page)).toHaveCount(4);
  await expect(node(page, "segment:hq-staff")).toContainText("社員用");
  await expect(node(page, "segment:hq-staff")).toContainText("VLAN 10");
  await expect(node(page, "device:hq-rt01").getByTestId("device-area")).toHaveText("本社 1F");
  // Host parts: .1 (router, staff), .2 (L3 switch, staff), .1 (L3 switch, guest), .10 (server, guest).
  await expect(page.getByTestId("tap-addresses")).toHaveText([".1", ".2", ".1", ".10"]);
  // The parts list is for diagrams; the legend chooses the buses.
  await expect(page.getByTestId("part-area")).toHaveCount(0);
  await page.getByTestId("legend-hq-guest").uncheck();
  await expect(node(page, "segment:hq-guest")).toHaveCount(0);
  await expect(node(page, "device:hq-sv01")).toHaveCount(0);
  await expect(node(page, "device:hq-core01")).toBeVisible();
  await page.screenshot({ path: "test-results/bus.png" });
});

test("the diagrams and the bus views have tabs of their own; adding in one adds a view of its kind", async ({ page }) => {
  await openBusView(page);
  await page.getByTestId("view-add-bus").click();
  await expect(page.locator('[role="tab"][data-testid^="view-tab-"]')).toHaveCount(2);
  await page.getByTestId("view-diagram").click();
  await expect(page.locator('[role="tab"][data-testid^="view-tab-"]')).toHaveCount(1);
  await expect(node(page, "area:hq")).toBeVisible();
  await expect(page.getByTestId("part-area")).toBeVisible();
  // Back in the BUS図 tab, the bus view last shown.
  await page.getByTestId("view-bus").click();
  await expect(page.locator('[role="tab"][aria-selected="true"][data-testid^="view-tab-"]')).toContainText("新しい BUS図 2");
  await expect(page.getByTestId("part-area")).toHaveCount(0);
});

test("a line to a bus follows the interface's address: written in the properties, not drawn or deleted by hand", async ({ page }) => {
  await openBusView(page);
  const before = await taps(page).count();
  // Drawn by hand from a device to a bus: nothing, and the screen says how lines come.
  await node(page, "device:hq-rt01").hover();
  await node(page, "device:hq-rt01").locator(".grip-left").hover();
  await page.mouse.down();
  const guest = await settledBox(page, "segment:hq-guest");
  await page.mouse.move(guest.x + guest.width - 20, guest.y + guest.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByTestId("notice")).toContainText("アドレスはプロパティで書きます");
  await expect(taps(page)).toHaveCount(before);

  // The router's WAN interface given an address in the guests' network: it belongs there, and a line is drawn.
  await node(page, "device:hq-rt01").click();
  await expect(page.getByTestId("iface-segment").first()).toContainText("なし");
  await page.getByTestId("prop-if-ipv4-0").fill("10.0.20.254/24");
  await page.getByTestId("prop-if-ipv4-0").press("Enter");
  await expect(taps(page)).toHaveCount(before + 1);
  await expect(page.getByTestId("tap-addresses").filter({ hasText: /^\.254$/ })).toHaveCount(1);
  await expect(page.getByTestId("iface-segment").first()).toHaveText("hq-guest (アドレスから)");
  expect(await yaml(page)).toContain("ipv4: 10.0.20.254/24");

  // A line cannot be deleted: it is there because of the address.
  await page.locator(".react-flow__controls-fitview").click();
  await page.locator(".react-flow__edge-tap").last().click({ force: true });
  await expect(page.getByTestId("tap-props")).toBeVisible();
  await page.keyboard.press("Delete");
  await expect(taps(page)).toHaveCount(before + 1);
});

test("a bus view dragged is the same after saving and opening again", async ({ page }) => {
  await openBusView(page);
  // The guest bus dragged above the router: a new row at the top.
  const rt = await settledBox(page, "device:hq-rt01");
  const guest = await settledBox(page, "segment:hq-guest");
  await page.mouse.move(guest.x + guest.width - 40, guest.y + guest.height / 2);
  await page.mouse.down();
  await page.mouse.move(rt.x + rt.width / 2, rt.y - 40, { steps: 15 });
  await page.mouse.up();
  await expect.poll(async () => (await settledBox(page, "segment:hq-guest")).y < (await settledBox(page, "device:hq-rt01")).y).toBe(true);

  const before = await files(page);
  const view = before.find((f) => f.text.includes("kind: bus"))!;
  expect(view.text).toContain("segments: [ hq-staff, hq-guest ]");
  expect(view.text).toContain("{ segment: hq-guest, row: 0, column: ");

  await page.reload();
  await page.getByTestId("open-input").setInputFiles(before.map((f) => ({ name: f.path, mimeType: "text/yaml", buffer: Buffer.from(f.text) })));
  await page.getByTestId("view-bus").click();
  await expect(page.locator('[role="tab"][data-testid^="view-tab-"]')).toHaveCount(1);
  await page.getByTestId("view-diagram").click();
  await expect(page.locator('[role="tab"][data-testid^="view-tab-"]')).toHaveCount(1);
  expect(await files(page)).toEqual(before);
});
