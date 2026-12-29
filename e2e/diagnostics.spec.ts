import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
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

const payload = (name: string, text: string) => ({ name, mimeType: "text/yaml", buffer: Buffer.from(text) });

test("a bus line is drawn exactly where the checker finds the address in the segment", async ({ page }) => {
  const facts = [
    'drawnw: "0.3.0"',
    "network: { id: n }",
    "areas:",
    "  - id: a",
    "devices:",
    "  - id: d",
    "    area: a",
    "    interfaces:",
    "      - { id: zero, ipv4: 10.0.0.01, segments: [s] }",
    "      - { id: prefix, ipv4: 10.0.0.5/99, segments: [s] }",
    "      - { id: outside, ipv4: 10.0.9.1, segments: [s] }",
    "      - { id: ok, ipv4: 10.0.0.7/24, segments: [s] }",
    "      - { id: zone, ipv6: fe80::1%eth0, segments: [s6] }",
    "segments:",
    "  - { id: s, areas: [a], ipv4: 10.0.0.0/24 }",
    "  - { id: s6, areas: [a], ipv6: fe80::/64 }",
    "",
  ].join("\n");
  const view = 'drawnwLayout: "0.3.0"\nsource: n.drawnw.yaml\nkind: bus\ntitle: B\nshow:\n  segments: [s, s6]\n';
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles([payload("n.drawnw.yaml", facts), payload("b.drawnw-layout.yaml", view)]);
  await expect(node(page, "segment:s")).toBeVisible();
  await expect(page.getByTestId("status")).toContainText("エラー 0 件 / 警告 4 件");
  await page.getByTestId("problems-toggle").click();
  const rules = await page.getByTestId("problem").locator("span.font-mono").filter({ hasText: /^W-/ }).allTextContents();
  // Leading zero and prefix 99: not addresses (W-2); outside the segment: W-5; a zone ID: W-3 (link-local).
  expect(rules.sort()).toEqual(["W-2", "W-2", "W-3", "W-5"]);
  // Lines only where an address is in the segment: ok (.7) and the zone ID read as fe80::1 (::1).
  await expect(page.getByTestId("tap-addresses")).toHaveText([".7", "::1"]);
});

test("view files are checked: their schema, and their cells against the facts, under a heading of their own", async ({ page }) => {
  const reference = readFileSync(join(FIXTURES, "valid/reference_example.yaml"), "utf8");
  const head = 'drawnwLayout: "0.3.0"\nsource: reference_example.yaml\nkind: diagram\n';
  await page.goto("/");
  await page.getByTestId("open-input").setInputFiles([
    payload("reference_example.yaml", reference),
    payload("a.drawnw-layout.yaml", `${head}title: A\nlayout:\n  - { device: hq-rt99, row: 0, column: 0 }\n  - { device: hq-rt01, row: 0, column: 0 }\n  - { device: hq-rt01, row: 1, column: 0 }\n`),
    payload("b.drawnw-layout.yaml", `${head}title: B\ncolor: red\n`),
  ]);
  await expect(node(page, "device:hq-rt01")).toBeVisible();
  // The reference example has two W-1 of its own.
  await expect(page.getByTestId("status")).toContainText("エラー 1 件 / 警告 4 件");
  await page.getByTestId("problems-toggle").click();
  const list = page.getByTestId("problems");
  await expect(list.locator("li")).toHaveText([/^drawnw ファイル$/, /^W-1/, /^W-1/, /^ビュー: A$/, /^LW-2.*hq-rt99/, /^LW-1.*hq-rt01/, /^ビュー: B$/, /^SCHEMA.*color/]);
  // A view's problem shows that view.
  await page.getByTestId("problem").last().click();
  await expect(page.getByRole("tab", { name: "B", selected: true })).toBeVisible();
});
