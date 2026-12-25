import { expect, type Page, test } from "@playwright/test";
import { join } from "node:path";

const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../drawnw-core"), "crates/drawnw-check/tests/fixtures");
const REFERENCE = join(FIXTURES, "valid/reference_example.yaml");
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
  await page.getByTestId("open-input").setInputFiles(REFERENCE);
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  await page.getByTestId("view-add-bus").click();
  await expect(node(page, "segment:hq-staff")).toBeVisible();
}

test("a bus view draws the segments as buses, the devices on them with their areas, and host addresses", async ({ page }) => {
  await openBusView(page);
  // Its tab is marked; the first view, a diagram, is not.
  await expect(page.locator('[data-testid^="view-kind-"]')).toHaveCount(1);
  await expect(node(page, "segment:hq-guest")).toBeVisible();
  // Not joined to a bus: not drawn. No clouds, no links.
  await expect(node(page, "device:br-rt01")).toHaveCount(0);
  await expect(node(page, "cloud:internet")).toHaveCount(0);
  await expect(page.locator(".react-flow__edge-link")).toHaveCount(0);
  await expect(node(page, "segment:hq-staff")).toContainText("社員用");
  await expect(node(page, "segment:hq-staff")).toContainText("VLAN 10");
  await expect(node(page, "device:hq-rt01").getByTestId("device-area")).toHaveText("本社 1F");
  await expect(page.getByTestId("tap-addresses").filter({ hasText: /^\.1$/ })).toHaveCount(1);
  // The parts list is for diagrams; the legend chooses the buses.
  await expect(page.getByTestId("part-area")).toHaveCount(0);
  await page.getByTestId("legend-hq-guest").uncheck();
  await expect(node(page, "segment:hq-guest")).toHaveCount(0);
  await expect(node(page, "device:hq-floor01")).toBeVisible();
  await page.screenshot({ path: "test-results/bus.png" });
});

test("a line drawn from a device to a bus puts an interface in the segment; deleting it takes it out", async ({ page }) => {
  await openBusView(page);
  const before = await taps(page).count();
  await node(page, "device:hq-rt01").hover();
  await node(page, "device:hq-rt01").locator(".grip-left").hover();
  await page.mouse.down();
  const guest = await settledBox(page, "segment:hq-guest");
  await page.mouse.move(guest.x + guest.width - 20, guest.y + guest.height / 2, { steps: 10 });
  await page.mouse.up();
  // Asked which interface: the router's, not in the segment yet.
  await expect(page.getByTestId("tap-interface")).toHaveValue("wan1");
  await page.getByTestId("tap-interface").fill("lan1");
  await page.getByTestId("tap-confirm").click();
  await expect(taps(page)).toHaveCount(before + 1);
  expect(await yaml(page)).toContain("segments: [ hq-staff, hq-guest ]");

  await page.locator(".react-flow__controls-fitview").click();
  await page.locator(".react-flow__edge-tap").last().click({ force: true });
  await expect(page.getByTestId("tap-props")).toBeVisible();
  await page.keyboard.press("Delete");
  await expect(taps(page)).toHaveCount(before);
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
  await expect(page.locator('[data-testid^="view-kind-"]')).toHaveCount(1);
  expect(await files(page)).toEqual(before);
});
