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

describe("fewer crossings", () => {
  const ep = (device: string, i: string) => ({ device, interface: i });

  it("puts the device nearer the cloud above, even when written second", async () => {
    const doc = {
      sites: [{ id: "a" }],
      clouds: [{ id: "c" }],
      devices: [{ id: "core", site: "a" }, { id: "rt", site: "a" }],
      links: [
        { type: "cable", endpoints: [ep("core", "e0"), ep("rt", "lan")] },
        { type: "carrier", endpoints: [ep("rt", "wan"), { cloud: "c" }] },
      ],
    };
    const { pos } = await layout(doc);
    expect(pos.get("device:rt")!.y).toBeLessThan(pos.get("device:core")!.y);
  });

  // a and b each link to the device below the other one, as written.
  const crossed = {
    sites: [{ id: "s" }],
    devices: ["a", "b", "x", "y"].map((id) => ({ id, site: "s" })),
    links: [
      { type: "cable", endpoints: [ep("a", "e0"), ep("y", "e0")] },
      { type: "cable", endpoints: [ep("b", "e0"), ep("x", "e0")] },
    ],
  };
  const sameOrder = (pos: Map<string, { x: number }>) =>
    pos.get("device:a")!.x < pos.get("device:b")!.x === pos.get("device:y")!.x < pos.get("device:x")!.x;

  it("orders a frame without order hints to uncross its links", async () => {
    expect(sameOrder((await layout(crossed)).pos)).toBe(true);
  });

  it("keeps the dragged order of a frame with order hints", async () => {
    const hints = {
      sites: [],
      nodes: {
        "device:a": { order: 0, layer: 0 },
        "device:b": { order: 1, layer: 0 },
        "device:x": { order: 2, layer: 1 },
        "device:y": { order: 3, layer: 1 },
      },
    };
    const { pos } = await layout(crossed, hints);
    expect(pos.get("device:x")!.x).toBeLessThan(pos.get("device:y")!.x);
    expect(pos.get("device:a")!.x).toBeLessThan(pos.get("device:b")!.x);
  });
});

it("keeps the order of site frames and clouds when links would rather swap them", async () => {
  const ep = (device: string, i: string) => ({ device, interface: i });
  const doc = {
    sites: [{ id: "a" }, { id: "b" }],
    clouds: [{ id: "c1" }, { id: "c2" }],
    devices: [{ id: "r", site: "a" }, { id: "s", site: "b" }],
    links: [
      { type: "carrier", endpoints: [ep("r", "wan"), { cloud: "c2" }] },
      { type: "carrier", endpoints: [ep("s", "wan"), { cloud: "c1" }] },
    ],
  };
  const { pos } = await layout(doc);
  expect(pos.get("site:a")!.x).toBeLessThan(pos.get("site:b")!.x);
  expect(pos.get("cloud:c1")!.x).toBeLessThan(pos.get("cloud:c2")!.x);
  const hinted = await layout(doc, { sites: ["b", "a"], nodes: { "cloud:c2": { order: 0 }, "cloud:c1": { order: 1 } } });
  expect(hinted.pos.get("site:b")!.x).toBeLessThan(hinted.pos.get("site:a")!.x);
  expect(hinted.pos.get("cloud:c2")!.x).toBeLessThan(hinted.pos.get("cloud:c1")!.x);
});

it("keeps devices without links in the order they are written", async () => {
  const { pos } = await layout({ sites: [{ id: "a" }], devices: [1, 2, 3, 4, 5].map((i) => ({ id: `r${i}`, site: "a" })) });
  const xs = [1, 2, 3, 4, 5].map((i) => pos.get(`device:r${i}`)!.x);
  expect(xs).toEqual([...xs].sort((a, b) => a - b));
});
