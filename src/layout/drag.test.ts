import { describe, expect, it } from "vitest";
import { toGraph } from "@/diagram/graph";
import { applyOps } from "@/model/docop";
import { dropNode } from "./drag";
import type { Box } from "./elk";
import { emptyHints } from "./hints";

const box = (x: number, y: number, w = 96, h = 72): Box => ({ x, y, width: w, height: h });

// Area a at (0,0) with r, s on the first row and t below; area b to the right with u.
const doc = {
  areas: [{ id: "a" }, { id: "b" }],
  devices: [
    { id: "r", area: "a" },
    { id: "s", area: "a" },
    { id: "t", area: "a" },
    { id: "u", area: "b" },
  ],
  clouds: [{ id: "c1" }, { id: "c2" }],
};
const positions = new Map([
  ["area:a", box(0, 200, 400, 300)],
  ["area:b", box(500, 200, 200, 200)],
  ["device:r", box(20, 60)],
  ["device:s", box(160, 60)],
  ["device:t", box(20, 180)],
  ["device:u", box(20, 60)],
  ["cloud:c1", box(0, 0, 120, 64)],
  ["cloud:c2", box(200, 0, 120, 64)],
]);
const graph = toGraph(doc);
const drop = (key: string, x: number, y: number) => dropNode(doc, graph, positions, emptyHints(), key, { x, y })!;

describe("dropNode", () => {
  it("moves a device left / right within its row", () => {
    // s dropped left of r: s, r on layer 0; t on layer 1.
    const r = drop("device:s", 10, 296);
    expect(r.ops).toEqual([]);
    expect(r.hints.nodes).toEqual({
      "device:s": { order: 0, layer: 0 },
      "device:r": { order: 1, layer: 0 },
      "device:t": { order: 2, layer: 1 },
    });
  });

  it("moves a device to another row, or to a new row", () => {
    expect(drop("device:t", 300, 296).hints.nodes).toMatchObject({
      "device:r": { layer: 0 },
      "device:s": { layer: 0 },
      "device:t": { layer: 0, order: 2 },
    });
    expect(drop("device:r", 60, 480).hints.nodes).toMatchObject({
      "device:s": { layer: 0 },
      "device:t": { layer: 1 },
      "device:r": { layer: 2 },
    });
  });

  it("moves a device to another area", () => {
    const r = drop("device:t", 650, 296);
    expect(applyOps(doc, r.ops)).toMatchObject({ devices: [{}, {}, { id: "t", area: "b" }, {}] });
    expect(r.marker.frame).toBe("area:b");
    expect(r.hints.nodes).toMatchObject({ "device:u": { layer: 0 }, "device:t": { layer: 0 } });
  });

  it("moves a device to the unassigned frame by removing its area", () => {
    const d = { ...doc, devices: [...doc.devices, { id: "x" }] };
    const g = toGraph(d);
    const pos = new Map([...positions, ["area:?", box(800, 200, 200, 200)], ["device:x", box(20, 60)]]);
    const r = dropNode(d, g, pos, emptyHints(), "device:r", { x: 900, y: 300 })!;
    expect((applyOps(d, r.ops) as typeof d).devices[0]).toEqual({ id: "r" });
  });

  it("reorders area frames", () => {
    expect(drop("area:b", 10, 300).hints.areas).toEqual(["b", "a"]);
    expect(drop("area:a", 900, 300).hints.areas).toEqual(["b", "a"]);
  });

  it("reorders clouds", () => {
    expect(drop("cloud:c2", 0, 30).hints.nodes).toEqual({ "cloud:c2": { order: 0, layer: 0 }, "cloud:c1": { order: 1, layer: 0 } });
  });

  it("keeps hints of other frames", () => {
    const hints = { areas: [], nodes: { "device:u": { order: 5, layer: 3 } } };
    const r = dropNode(doc, graph, positions, hints, "device:s", { x: 10, y: 296 })!;
    expect(r.hints.nodes["device:u"]).toEqual({ order: 5, layer: 3 });
  });

  it("moves a device into the innermost frame at the drop point", () => {
    const d = { areas: [{ id: "a" }, { id: "a1", parent: "a" }], devices: [{ id: "r", area: "a" }] };
    const pos = new Map([
      ["area:a", box(0, 0, 600, 400)],
      ["area:a1", box(200, 100, 300, 250)],
      ["device:r", box(20, 60)],
    ]);
    const r = dropNode(d, toGraph(d), pos, emptyHints(), "device:r", { x: 350, y: 250 })!;
    expect(applyOps(d, r.ops)).toMatchObject({ devices: [{ id: "r", area: "a1" }] });
    expect(r.marker.frame).toBe("area:a1");
  });

  it("reorders an area only among the areas in the same frame", () => {
    const d = { areas: [{ id: "a" }, { id: "a1", parent: "a" }, { id: "a2", parent: "a" }, { id: "b" }] };
    const pos = new Map([
      ["area:a", box(0, 0, 600, 400)],
      ["area:a1", box(20, 100, 200, 200)],
      ["area:a2", box(300, 100, 200, 200)],
      ["area:b", box(700, 0, 200, 200)],
    ]);
    const r = dropNode(d, toGraph(d), pos, { areas: ["b", "a"], nodes: {} }, "area:a2", { x: 0, y: 150 })!;
    expect(r.ops).toEqual([]);
    expect(r.hints.areas).toEqual(["b", "a", "a2", "a1"]);
  });

  it("does not move a ?", () => {
    const d = { devices: [{ id: "r" }], links: [{ endpoints: [{ device: "r", interface: "e" }, { unknown: true }] }] };
    const pos = new Map([["device:r", box(0, 0)], ["unknown:r/e", box(0, 100, 40, 40)]]);
    expect(dropNode(d, toGraph(d), pos, emptyHints(), "unknown:r/e", { x: 0, y: 0 })).toBeNull();
  });
});
