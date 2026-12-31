import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../drawnw-core"), "crates/drawnw-check/tests/fixtures");
const REFERENCE = join(FIXTURES, "valid/reference_example.yaml");
const node = (page: Page, key: string) => page.locator(`.react-flow__node[data-id="${key}"]`);

async function exportAll(page: Page) {
  const downloads: { name: string; text: string; bytes: Buffer }[] = [];
  page.on("download", async (d) => {
    const path = await d.path();
    const bytes = readFileSync(path);
    downloads.push({ name: d.suggestedFilename(), text: bytes.toString("utf8"), bytes });
  });
  return downloads;
}

/** The files that would be written now (window.__drawnw). */
const files = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __drawnw: { files(): Promise<{ path: string; text: string }[]> } }).__drawnw.files());

async function settledBox(page: Page, key: string) {
  let prev = await node(page, key).boundingBox();
  for (;;) {
    await page.waitForTimeout(100);
    const box = await node(page, key).boundingBox();
    if (box && prev && box.x === prev.x && box.y === prev.y && box.width === prev.width) return box;
    prev = box;
  }
}

test("writes the opened file as it is while unchanged, under the network's name, with a file for its view", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(REFERENCE);
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  const downloads = await exportAll(page);
  await page.getByTestId("export").click();
  await expect.poll(() => downloads.length).toBe(2);
  const view = downloads.find((d) => d.name.endsWith(".drawnw-layout.yaml"))!;
  // Named after the network (サンプル社ネットワーク), not the file opened.
  expect(downloads.map((d) => d.name)).toContain("サンプル社ネットワーク.drawnw.yaml");
  expect(view.name).toBe("サンプル社ネットワーク.サンプル社ネットワーク.drawnw-layout.yaml");
  expect(downloads.find((d) => d.name === "サンプル社ネットワーク.drawnw.yaml")!.text).toBe(readFileSync(REFERENCE, "utf8"));
  expect(view.text).toContain('drawnwLayout: "0.4.0"');
  expect(view.text).toContain("source: サンプル社ネットワーク.drawnw.yaml");
  expect(view.text).toContain("{ device: hq-rt01, row: ");
});

test("views made, dragged, joined and shown differently are the same after saving and opening again", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(REFERENCE);
  await expect(node(page, "device:hq-rt01")).toBeVisible();

  // A second view drawing the staff segment.
  await page.getByTestId("view-add").click();
  await page.getByTestId("legend-hq-staff").check();
  await expect(page.getByTestId("segment-region-hq-staff")).toBeVisible();

  // In the first: the core switch dragged beside the router, and a new line.
  await page.locator('[role="tab"][data-testid^="view-tab-"]').first().click();
  await expect(page.getByTestId("segment-region-hq-staff")).toHaveCount(0);
  const rt = await settledBox(page, "device:hq-rt01");
  const core = await settledBox(page, "device:hq-core01");
  await page.mouse.move(core.x + core.width / 2, core.y + core.height / 2);
  await page.mouse.down();
  await page.mouse.move(rt.x + rt.width * 2.2, rt.y + rt.height / 2, { steps: 15 });
  await page.mouse.up();
  // On the router's row: level with it.
  await expect
    .poll(async () => {
      const [a, b] = [await settledBox(page, "device:hq-core01"), await settledBox(page, "device:hq-rt01")];
      return a.y < b.y + b.height && b.y < a.y + a.height && a.x > b.x;
    })
    .toBe(true);
  await page.locator(".react-flow__controls-fitview").click();
  const edges = await page.locator(".react-flow__edge").count();
  await node(page, "device:hq-floor01").hover();
  await node(page, "device:hq-floor01").locator(".grip-right").hover();
  await page.mouse.down();
  const br = await settledBox(page, "device:br-rt01");
  await page.mouse.move(br.x + br.width / 2, br.y + br.height / 3, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator(".react-flow__edge")).toHaveCount(edges + 1);

  const before = await files(page);
  expect(before).toHaveLength(3);
  const downloads = await exportAll(page);
  await page.getByTestId("export-zip").click();
  await expect.poll(() => downloads.length).toBe(1);

  await page.reload();
  await page.getByTestId("open-input").setInputFiles({ name: downloads[0]!.name, mimeType: "application/zip", buffer: downloads[0]!.bytes });
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  await expect(page.locator('[role="tab"][data-testid^="view-tab-"]')).toHaveCount(2);
  expect(await files(page)).toEqual(before);
});

test("writes a changed file at once, keeping its comments and layout", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(REFERENCE);
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  await page.getByTestId("prop-network-name").fill("変更後");
  await page.getByTestId("prop-network-name").press("Enter");
  const downloads = await exportAll(page);

  await page.getByTestId("export").click();
  await expect.poll(() => downloads.length).toBe(2);
  const yaml = downloads.find((d) => !d.name.endsWith(".drawnw-layout.yaml"))!.text;
  // Only the name changed: the comment and everything else are as opened.
  const opened = readFileSync(REFERENCE, "utf8");
  expect(yaml).toBe(opened.replace("name: サンプル社ネットワーク", "name: 変更後"));
  expect(yaml).toContain("# 仕様");
});

test("writes a view file keeping its comments, after the view changed", async ({ page }) => {
  const view = [
    'drawnwLayout: "0.4.0"',
    "# 本社だけを描く",
    "source: reference_example.yaml",
    "kind: diagram",
    "title: 本社",
    "show:",
    "  include: { areas: [hq] }  # 本社",
    "layout:",
    "  # ルーターは左上",
    "  - { device: hq-rt01, row: 0, column: 0 }",
    "",
  ].join("\n");
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles([
    { name: "reference_example.yaml", mimeType: "text/yaml", buffer: readFileSync(REFERENCE) },
    { name: "hq.drawnw-layout.yaml", mimeType: "text/yaml", buffer: Buffer.from(view) },
  ]);
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  // The view changes: a device dragged one row down, as the drag tests do it.
  const box = (await settledBox(page, "device:hq-rt01"))!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 5, box.y + box.height / 2 + 5, { steps: 2 });
  await page.mouse.up();

  const written = (await files(page)).find((f) => f.path.endsWith(".drawnw-layout.yaml"))!.text;
  expect(written).toContain("# 本社だけを描く\n");
  expect(written).toContain("  include: { areas: [hq] }  # 本社\n");
  expect(written).toContain("layout:\n  # ルーターは左上\n  - { device: hq-rt01, ");
  expect(written).toContain("source: サンプル社ネットワーク.drawnw.yaml\n");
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

test("the YAML tab shows the file of each view, as it would be written", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(REFERENCE);
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  await page.getByTestId("view-add").click();
  await page.getByTestId("view-yaml").click();
  const lines = page.getByTestId("yaml-view").locator(".view-lines");
  await expect(lines).toContainText("drawnw:");
  const tabs = page.locator('[data-testid^="yaml-file-"]');
  await expect(tabs).toHaveCount(3);
  await expect(tabs.nth(2)).toHaveText("サンプル社ネットワーク.新しい図.drawnw-layout.yaml");
  await tabs.nth(2).click();
  await expect(lines).toContainText('drawnwLayout: "0.4.0"');
  await expect(lines).toContainText("title: 新しい図");
  await expect(lines).toContainText("device: hq-rt01");
  // Back to the drawnw file.
  await page.getByTestId("yaml-file-facts").click();
  await expect(lines).toContainText("drawnw:");
});

test("the drawnw file is named after the network's name, the view files following", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles(REFERENCE);
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  await page.getByTestId("prop-network-name").fill("東京本社");
  await page.getByTestId("prop-network-name").press("Enter");
  await page.getByTestId("view-yaml").click();
  const tabs = page.locator('[data-testid^="yaml-file-"]');
  await expect(tabs.nth(0)).toHaveText("東京本社.drawnw.yaml");
  await expect(tabs.nth(1)).toHaveText("東京本社.サンプル社ネットワーク.drawnw-layout.yaml");
  await tabs.nth(1).click();
  await expect(page.getByTestId("yaml-view").locator(".view-lines")).toContainText("source: 東京本社.drawnw.yaml");
});
