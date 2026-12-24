import { expect, type Page, test } from "@playwright/test";
import { join } from "node:path";

// Each column is as wide as the widest in it, its items centred on it: a wide device widens its
// own column, not every column of its frame. Sizes on screen follow the zoom, so what is checked is
// how they compare.

const node = (page: Page, key: string) => page.locator(`.react-flow__node[data-id="${key}"]`);

async function settledBox(page: Page, key: string) {
  let prev = await node(page, key).boundingBox();
  for (;;) {
    await page.waitForTimeout(100);
    const box = await node(page, key).boundingBox();
    if (box && prev && box.x === prev.x && box.y === prev.y && box.width === prev.width) return box;
    prev = box;
  }
}

async function open(page: Page, file: string, last: string) {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(join(import.meta.dirname, "fixtures", file));
  await expect(node(page, last)).toBeAttached();
  await settledBox(page, last);
  await expect(page.getByTestId("status")).toContainText("エラー 0 件");
}

const centre = (b: { x: number; width: number }) => b.x + b.width / 2;

test("a wide device widens its own column only, and what is above or below it is centred on it", async ({ page }) => {
  await open(page, "wide-columns.yaml", "device:hq-sw06");
  const core = await settledBox(page, "device:hq-core01");
  const rt = await settledBox(page, "device:hq-rt01");
  const sw = await Promise.all([1, 2, 3, 4, 5, 6].map((k) => settledBox(page, `device:hq-sw0${k}`)));
  // The switches below core01 are not core01's width apart; past sw01 (in core01's column), a gap
  // narrower than a switch.
  for (let k = 1; k < sw.length; k++) {
    expect(centre(sw[k]!) - centre(sw[k - 1]!), `hq-sw0${k + 1}`).toBeLessThan(core.width);
    if (k >= 2) expect(sw[k]!.x - (sw[k - 1]!.x + sw[k - 1]!.width), `hq-sw0${k + 1}`).toBeLessThan(sw[k]!.width);
  }
  // rt01, core01 and sw01 share the first column: centred on it.
  expect(Math.abs(centre(rt) - centre(core))).toBeLessThan(1);
  expect(Math.abs(centre(sw[0]!) - centre(core))).toBeLessThan(1);
});

test("a wide frame does not widen the columns of the frame it is in, many areas and devices", async ({ page }) => {
  await open(page, "wide-columns-large.yaml", "device:sapporo-pc02");
  // In the server room, the servers are a gap apart, not the switch's width apart.
  const sw = await settledBox(page, "device:hq-sv-sw01");
  const sv = await Promise.all([1, 2, 3, 4, 5, 6].map((k) => settledBox(page, `device:hq-sv0${k}`)));
  for (let k = 1; k < sv.length; k++) expect(centre(sv[k]!) - centre(sv[k - 1]!), `hq-sv0${k + 1}`).toBeLessThan(sw.width);
  // The head office holds four floors and its own devices; with every column as wide as its widest
  // it was 55 times a sales office (with columns sized each, 11 times).
  const hq = await settledBox(page, "area:hq");
  const nagoya = await settledBox(page, "area:nagoya");
  expect(hq.width / nagoya.width).toBeLessThan(20);
});
