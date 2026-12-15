import { parse } from "@drawnw/core";
import ELK from "elkjs/lib/elk.bundled.js";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { toGraph } from "@/diagram/graph";
import { emptyHints, type LayoutHints } from "./hints";
import { positionsOf, toElk } from "./elk";

const FIXTURES = join(
  process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../../drawnw-core"),
  "crates/drawnw-check/tests/fixtures",
);
const elk = new ELK();

async function layout(doc: unknown, hints: LayoutHints = emptyHints()) {
  const graph = toGraph(doc);
  return { graph, pos: positionsOf(await elk.layout(toElk(graph, hints))) };
}

describe("layout of every drawnw-core test file", () => {
  const files = ["valid", "invalid", "warning"].flatMap((d) =>
    readdirSync(join(FIXTURES, d))
      .filter((f) => f.endsWith(".yaml"))
      .map((f) => `${d}/${f}`),
  );
  it.each(files)("%s", async (f) => {
    const p = parse(readFileSync(join(FIXTURES, f), "utf8"));
    if (!p.ok) return;
    const { graph, pos } = await layout(p.value);
    for (const n of graph.nodes) expect(pos.has(n.key), n.key).toBe(true);
    for (const s of graph.sites) expect(pos.has(s.key), s.key).toBe(true);
  });
});

describe("hints", () => {
  const doc = {
    sites: [{ id: "a" }, { id: "b" }],
    devices: [
      { id: "r", site: "a" },
      { id: "s", site: "a" },
      { id: "t", site: "a" },
      { id: "u", site: "b" },
    ],
  };

  it("orders devices in a site by `order`, others as written", async () => {
    const { pos } = await layout(doc, { sites: [], nodes: { "device:t": { order: 0 }, "device:s": { order: 1 } } });
    const x = (k: string) => pos.get(k)!.x;
    expect(x("device:t")).toBeLessThan(x("device:s"));
    expect(x("device:s")).toBeLessThan(x("device:r"));
  });

  it("puts devices on the hinted layer, with or without hints on the others", async () => {
    const { pos } = await layout(doc, { sites: [], nodes: { "device:s": { layer: 1 }, "device:r": { layer: 0 } } });
    const y = (k: string) => pos.get(k)!.y;
    expect(y("device:s")).toBeGreaterThan(y("device:r"));
    expect(y("device:t")).toBeGreaterThanOrEqual(0);
  });

  it("orders site frames by `sites`", async () => {
    const plain = await layout(doc);
    expect(plain.pos.get("site:a")!.x).toBeLessThan(plain.pos.get("site:b")!.x);
    const hinted = await layout(doc, { sites: ["b", "a"], nodes: {} });
    expect(hinted.pos.get("site:b")!.x).toBeLessThan(hinted.pos.get("site:a")!.x);
  });

  it("puts devices without a known site, and ? next to their device, in frames", async () => {
    const d = {
      sites: [{ id: "a" }],
      devices: [{ id: "r", site: "a" }, { id: "x" }],
      links: [{ type: "cable", endpoints: [{ device: "r", interface: "e0" }, { unknown: true }] }],
    };
    const graph = toGraph(d);
    expect(graph.sites.map((s) => s.key)).toEqual(["site:a", "site:?"]);
    expect(graph.nodes.find((n) => n.key === "unknown:r/e0")).toMatchObject({ parent: "site:a" });
    const { pos } = await layout(d);
    expect(pos.has("unknown:r/e0")).toBe(true);
  });
});

it("puts clouds above the sites they connect", async () => {
  const doc = {
    sites: [{ id: "a" }],
    devices: [{ id: "r", site: "a" }],
    clouds: [{ id: "c" }],
    links: [{ type: "carrier", endpoints: [{ device: "r", interface: "wan" }, { cloud: "c" }] }],
  };
  const { pos } = await layout(doc);
  expect(pos.get("cloud:c")!.y).toBeLessThan(pos.get("site:a")!.y);
});

it("gives an empty site frame a size", async () => {
  const { pos } = await layout({ sites: [{ id: "a" }] });
  expect(pos.get("site:a")!.width).toBeGreaterThanOrEqual(200);
  expect(pos.get("site:a")!.height).toBeGreaterThanOrEqual(140);
});

it("puts a ? one layer below its device when the frame has layers", async () => {
  const doc = {
    sites: [{ id: "a" }],
    devices: [{ id: "r", site: "a" }, { id: "s", site: "a" }],
    links: [{ type: "cable", endpoints: [{ device: "s", interface: "e" }, { unknown: true }] }],
  };
  const { pos } = await layout(doc, { sites: [], nodes: { "device:r": { order: 0, layer: 0 }, "device:s": { order: 1, layer: 1 } } });
  expect(pos.get("unknown:s/e")!.y).toBeGreaterThan(pos.get("device:s")!.y);
});

it("keeps linked devices side by side when they are hinted to the same layer", async () => {
  const ep = (device: string, i: string) => ({ device, interface: i });
  const doc = {
    sites: [{ id: "a" }],
    devices: [{ id: "r", site: "a" }, { id: "s", site: "a" }],
    links: [{ type: "cable", endpoints: [ep("r", "e0"), ep("s", "e0")] }],
  };
  const plain = await layout(doc);
  expect(plain.pos.get("device:s")!.y).toBeGreaterThan(plain.pos.get("device:r")!.y);
  const { pos } = await layout(doc, { sites: [], nodes: { "device:r": { order: 0, layer: 0 }, "device:s": { order: 1, layer: 0 } } });
  expect(pos.get("device:s")!.y).toBe(pos.get("device:r")!.y);
  expect(pos.get("device:s")!.x).toBeGreaterThan(pos.get("device:r")!.x);
});

it("still lays out links between frames whose devices have the same layer number", async () => {
  const ep = (device: string, i: string) => ({ device, interface: i });
  const doc = {
    sites: [{ id: "a" }, { id: "b" }],
    devices: [{ id: "r", site: "a" }, { id: "s", site: "b" }],
    clouds: [{ id: "c" }],
    links: [{ type: "carrier", endpoints: [ep("r", "wan"), { cloud: "c" }] }],
  };
  const { pos } = await layout(doc, { sites: [], nodes: { "device:r": { order: 0, layer: 0 }, "cloud:c": { order: 0, layer: 0 } } });
  expect(pos.get("cloud:c")!.y).toBeLessThan(pos.get("site:a")!.y);
});
