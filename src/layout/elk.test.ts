import { parse } from "@drawnw/core";
import ELK from "elkjs/lib/elk.bundled.js";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { toGraph } from "@/diagram/graph";
import { emptyHints, type LayoutHints } from "./hints";
import { absoluteBox, positionsOf, toElk } from "./elk";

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
    for (const s of graph.areas) expect(pos.has(s.key), s.key).toBe(true);
  });
});

describe("hints", () => {
  const doc = {
    areas: [{ id: "a" }, { id: "b" }],
    devices: [
      { id: "r", area: "a" },
      { id: "s", area: "a" },
      { id: "t", area: "a" },
      { id: "u", area: "b" },
    ],
  };

  it("orders devices in a area by `order`, others as written", async () => {
    const { pos } = await layout(doc, { areas: [], nodes: { "device:t": { order: 0 }, "device:s": { order: 1 } } });
    const x = (k: string) => pos.get(k)!.x;
    expect(x("device:t")).toBeLessThan(x("device:s"));
    expect(x("device:s")).toBeLessThan(x("device:r"));
  });

  it("puts devices on the hinted layer, with or without hints on the others", async () => {
    const { pos } = await layout(doc, { areas: [], nodes: { "device:s": { layer: 1 }, "device:r": { layer: 0 } } });
    const y = (k: string) => pos.get(k)!.y;
    expect(y("device:s")).toBeGreaterThan(y("device:r"));
    expect(y("device:t")).toBeGreaterThanOrEqual(0);
  });

  it("orders area frames by `areas`", async () => {
    const plain = await layout(doc);
    expect(plain.pos.get("area:a")!.x).toBeLessThan(plain.pos.get("area:b")!.x);
    const hinted = await layout(doc, { areas: ["b", "a"], nodes: {} });
    expect(hinted.pos.get("area:b")!.x).toBeLessThan(hinted.pos.get("area:a")!.x);
  });

  it("puts devices without a known area, and ? next to their device, in frames", async () => {
    const d = {
      areas: [{ id: "a" }],
      devices: [{ id: "r", area: "a" }, { id: "x" }],
      links: [{ type: "cable", endpoints: [{ device: "r", interface: "e0" }, { unknown: true }] }],
    };
    const graph = toGraph(d);
    expect(graph.areas.map((s) => s.key)).toEqual(["area:a", "area:?"]);
    expect(graph.nodes.find((n) => n.key === "unknown:r/e0")).toMatchObject({ parent: "area:a" });
    const { pos } = await layout(d);
    expect(pos.has("unknown:r/e0")).toBe(true);
  });
});

it("puts clouds above the areas they connect", async () => {
  const doc = {
    areas: [{ id: "a" }],
    devices: [{ id: "r", area: "a" }],
    clouds: [{ id: "c" }],
    links: [{ type: "carrier", endpoints: [{ device: "r", interface: "wan" }, { cloud: "c" }] }],
  };
  const { pos } = await layout(doc);
  expect(pos.get("cloud:c")!.y).toBeLessThan(pos.get("area:a")!.y);
});

it("gives an empty area frame a size", async () => {
  const { pos } = await layout({ areas: [{ id: "a" }] });
  expect(pos.get("area:a")!.width).toBeGreaterThanOrEqual(200);
  expect(pos.get("area:a")!.height).toBeGreaterThanOrEqual(140);
});

it("puts a ? one layer below its device when the frame has layers", async () => {
  const doc = {
    areas: [{ id: "a" }],
    devices: [{ id: "r", area: "a" }, { id: "s", area: "a" }],
    links: [{ type: "cable", endpoints: [{ device: "s", interface: "e" }, { unknown: true }] }],
  };
  const { pos } = await layout(doc, { areas: [], nodes: { "device:r": { order: 0, layer: 0 }, "device:s": { order: 1, layer: 1 } } });
  expect(pos.get("unknown:s/e")!.y).toBeGreaterThan(pos.get("device:s")!.y);
});

it("keeps linked devices side by side when they are hinted to the same layer", async () => {
  const ep = (device: string, i: string) => ({ device, interface: i });
  const doc = {
    areas: [{ id: "a" }],
    devices: [{ id: "r", area: "a" }, { id: "s", area: "a" }],
    links: [{ type: "cable", endpoints: [ep("r", "e0"), ep("s", "e0")] }],
  };
  const plain = await layout(doc);
  expect(plain.pos.get("device:s")!.y).toBeGreaterThan(plain.pos.get("device:r")!.y);
  const { pos } = await layout(doc, { areas: [], nodes: { "device:r": { order: 0, layer: 0 }, "device:s": { order: 1, layer: 0 } } });
  expect(pos.get("device:s")!.y).toBe(pos.get("device:r")!.y);
  expect(pos.get("device:s")!.x).toBeGreaterThan(pos.get("device:r")!.x);
});

it("still lays out links between frames whose devices have the same layer number", async () => {
  const ep = (device: string, i: string) => ({ device, interface: i });
  const doc = {
    areas: [{ id: "a" }, { id: "b" }],
    devices: [{ id: "r", area: "a" }, { id: "s", area: "b" }],
    clouds: [{ id: "c" }],
    links: [{ type: "carrier", endpoints: [ep("r", "wan"), { cloud: "c" }] }],
  };
  const { pos } = await layout(doc, { areas: [], nodes: { "device:r": { order: 0, layer: 0 }, "cloud:c": { order: 0, layer: 0 } } });
  expect(pos.get("cloud:c")!.y).toBeLessThan(pos.get("area:a")!.y);
});

describe("fewer crossings", () => {
  const ep = (device: string, i: string) => ({ device, interface: i });

  it("puts the device nearer the cloud above, even when written second", async () => {
    const doc = {
      areas: [{ id: "a" }],
      clouds: [{ id: "c" }],
      devices: [{ id: "core", area: "a" }, { id: "rt", area: "a" }],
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
    areas: [{ id: "s" }],
    devices: ["a", "b", "x", "y"].map((id) => ({ id, area: "s" })),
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
      areas: [],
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

it("keeps the order of area frames and clouds when links would rather swap them", async () => {
  const ep = (device: string, i: string) => ({ device, interface: i });
  const doc = {
    areas: [{ id: "a" }, { id: "b" }],
    clouds: [{ id: "c1" }, { id: "c2" }],
    devices: [{ id: "r", area: "a" }, { id: "s", area: "b" }],
    links: [
      { type: "carrier", endpoints: [ep("r", "wan"), { cloud: "c2" }] },
      { type: "carrier", endpoints: [ep("s", "wan"), { cloud: "c1" }] },
    ],
  };
  const { pos } = await layout(doc);
  expect(pos.get("area:a")!.x).toBeLessThan(pos.get("area:b")!.x);
  expect(pos.get("cloud:c1")!.x).toBeLessThan(pos.get("cloud:c2")!.x);
  const hinted = await layout(doc, { areas: ["b", "a"], nodes: { "cloud:c2": { order: 0 }, "cloud:c1": { order: 1 } } });
  expect(hinted.pos.get("area:b")!.x).toBeLessThan(hinted.pos.get("area:a")!.x);
  expect(hinted.pos.get("cloud:c2")!.x).toBeLessThan(hinted.pos.get("cloud:c1")!.x);
});

it("keeps devices without links in the order they are written", async () => {
  const { pos } = await layout({ areas: [{ id: "a" }], devices: [1, 2, 3, 4, 5].map((i) => ({ id: `r${i}`, area: "a" })) });
  const xs = [1, 2, 3, 4, 5].map((i) => pos.get(`device:r${i}`)!.x);
  expect(xs).toEqual([...xs].sort((a, b) => a - b));
});

describe("nested areas", () => {
  const doc = {
    areas: [{ id: "hq" }, { id: "f1", parent: "hq" }, { id: "f3", parent: "hq" }, { id: "br" }],
    devices: [
      { id: "rt", area: "hq" },
      { id: "core", area: "f1" },
      { id: "floor", area: "f3" },
      { id: "br-rt", area: "br" },
    ],
    links: [
      { type: "cable", endpoints: [{ device: "rt", interface: "e0" }, { device: "core", interface: "e0" }] },
      { type: "cable", endpoints: [{ device: "core", interface: "e1" }, { device: "floor", interface: "e0" }] },
    ],
  };

  const inside = (inner: { x: number; y: number; width: number; height: number }, outer: { width: number; height: number }) =>
    inner.x >= 0 && inner.y >= 0 && inner.x + inner.width <= outer.width && inner.y + inner.height <= outer.height;

  it("puts child frames and their devices inside their parent", async () => {
    const { graph, pos } = await layout(doc);
    const elk = toElk(graph, emptyHints());
    const hq = elk.children!.find((c) => c.id === "area:hq")!;
    expect(hq.children!.map((c) => c.id)).toEqual(["device:rt", "area:f1", "area:f3"]);
    expect(hq.children!.find((c) => c.id === "area:f1")!.children!.map((c) => c.id)).toEqual(["device:core"]);
    // A link between two child frames is laid out in the parent, between the frames.
    expect(hq.edges!.map((e) => [e.sources[0], e.targets[0]])).toEqual(
      expect.arrayContaining([
        ["device:rt", "area:f1"],
        ["area:f1", "area:f3"],
      ]),
    );
    expect(inside(pos.get("area:f1")!, pos.get("area:hq")!)).toBe(true);
    expect(inside(pos.get("area:f3")!, pos.get("area:hq")!)).toBe(true);
    expect(inside(pos.get("device:core")!, pos.get("area:f1")!)).toBe(true);
    expect(pos.get("device:rt")!.y).toBeLessThan(pos.get("area:f1")!.y);
  });

  it("orders frames among those with the same parent by `areas`", async () => {
    // Without links, the two floors are side by side.
    const d = { ...doc, links: [] };
    const plain = await layout(d);
    expect(plain.pos.get("area:f1")!.x).toBeLessThan(plain.pos.get("area:f3")!.x);
    const hinted = await layout(d, { areas: ["f3", "f1"], nodes: {} });
    expect(hinted.pos.get("area:f3")!.x).toBeLessThan(hinted.pos.get("area:f1")!.x);
  });

  it("gives absolute boxes by adding up the frames", async () => {
    const { graph, pos } = await layout(doc);
    const core = absoluteBox(graph, pos, "device:core")!;
    const x = pos.get("area:hq")!.x + pos.get("area:f1")!.x + pos.get("device:core")!.x;
    expect(core.x).toBe(x);
  });

  it("lays out areas whose parents loop", async () => {
    const d = { areas: [{ id: "a", parent: "b" }, { id: "b", parent: "a" }], devices: [{ id: "r", area: "a" }] };
    const { graph, pos } = await layout(d);
    for (const a of graph.areas) expect(pos.has(a.key)).toBe(true);
    expect(pos.has("device:r")).toBe(true);
  });
});

describe("loose ? / ×", () => {
  it("are laid out in their area's frame like devices, by their hints", async () => {
    const graph = toGraph({ areas: [{ id: "a" }], devices: [{ id: "r", area: "a" }, { id: "s", area: "a" }] }, ["loose:unknown:1", "loose:none:2"], {
      "loose:unknown:1": "a",
    });
    // The ? between r and s on the first row; the × at the top.
    const hints: LayoutHints = {
      areas: [],
      nodes: { "device:r": { order: 0, layer: 0 }, "loose:unknown:1": { order: 1, layer: 0 }, "device:s": { order: 2, layer: 0 } },
    };
    const tree = toElk(graph, hints);
    expect(tree.children!.find((c) => c.id === "area:a")!.children!.map((c) => c.id)).toEqual(["device:r", "loose:unknown:1", "device:s"]);
    expect(tree.children!.map((c) => c.id)).toEqual(["area:a", "loose:none:2"]);
    const pos = positionsOf(await elk.layout(tree));
    const x = (k: string) => pos.get(k)!.x;
    expect(x("device:r")).toBeLessThan(x("loose:unknown:1"));
    expect(x("loose:unknown:1")).toBeLessThan(x("device:s"));
  });
});

describe("space between layers", () => {
  const space = (n: number) => {
    const devices = [{ id: "c", area: "a" }, ...Array.from({ length: n }, (_, i) => ({ id: `s${i}`, area: "a" }))];
    const links = devices.slice(1).map((d) => ({ type: "cable", endpoints: [{ device: "c", interface: `p${d.id}` }, { device: d.id, interface: "up" }] }));
    const tree = toElk(toGraph({ areas: [{ id: "a" }], devices, links }), emptyHints());
    return Number(tree.children!.find((c) => c.id === "area:a")!.layoutOptions!["elk.layered.spacing.nodeNodeBetweenLayers"]);
  };

  it("grows with the lines leaving one device, one 0.75rem lane each", () => {
    expect(space(2)).toBe(3.5 * 16);
    expect(space(8)).toBe(9 * 0.75 * 16);
    expect(space(40)).toBe(17 * 0.75 * 16);
  });
});

describe("rows of area frames", () => {
  it("puts frames on the rows of their hints, inside a frame and at the top, with its devices", async () => {
    const doc = {
      areas: [{ id: "a" }, { id: "b" }, { id: "a1", parent: "a" }, { id: "a2", parent: "a" }],
      devices: [{ id: "r", area: "a" }],
    };
    // b below a; in a, a1 beside r and a2 below them.
    const hints: LayoutHints = {
      areas: [],
      nodes: {
        "area:a": { order: 0, layer: 0 },
        "area:b": { order: 1, layer: 1 },
        "device:r": { order: 0, layer: 0 },
        "area:a1": { order: 1, layer: 0 },
        "area:a2": { order: 2, layer: 1 },
      },
    };
    const { pos } = await layout(doc, hints);
    const a = pos.get("area:a")!;
    const b = pos.get("area:b")!;
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
    const r = pos.get("device:r")!;
    const a1 = pos.get("area:a1")!;
    const a2 = pos.get("area:a2")!;
    expect(a1.x).toBeGreaterThan(r.x);
    expect(a2.y).toBeGreaterThanOrEqual(Math.max(r.y + r.height, a1.y + a1.height));
  });

  it("keeps a line between two frames on one row out of ELK", () => {
    const doc = {
      areas: [{ id: "a" }, { id: "b" }],
      devices: [{ id: "r", area: "a" }, { id: "s", area: "b" }],
      links: [{ type: "cable", endpoints: [{ device: "r", interface: "e0" }, { device: "s", interface: "e0" }] }],
    };
    const rowed: LayoutHints = { areas: [], nodes: { "area:a": { order: 0, layer: 0 }, "area:b": { order: 1, layer: 0 } } };
    expect(toElk(toGraph(doc), rowed).edges).toEqual([]);
    expect(toElk(toGraph(doc), emptyHints()).edges).toHaveLength(1);
  });
});
