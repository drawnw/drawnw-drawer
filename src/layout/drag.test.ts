import { describe, expect, it } from "vitest";
import { toGraph } from "@/diagram/graph";
import { applyOps, type DocOp } from "@/model/docop";
import { dropNode, frameNear, freezeHints, type Point } from "./drag";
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

  it("marks the place with a vertical bar on a row, a horizontal one for a new row", () => {
    // Between r (x 20..116) and s (x 160..256) on the first row (y 260..332).
    expect(drop("device:t", 140, 296).marker).toEqual({ frame: "area:a", x: 136, y: 260, width: 4, height: 72 });
    // As wide as the others and the dropped node (s at x 152..248: 20..248), between the rows
    // (r bottom 332, t top 380); then below the last row.
    expect(drop("device:s", 200, 356).marker).toEqual({ frame: "area:a", x: 20, y: 354, width: 228, height: 4 });
    expect(drop("device:r", 60, 480).marker).toEqual({ frame: "area:a", x: 12, y: 462, width: 244, height: 4 });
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
    // Left edges at x = -50 / 900, the pointer outside every frame.
    const areas = (key: string, x: number) => dropNode(doc, graph, positions, emptyHints(), key, { x, y: 300 }, { x, y: 100 })!;
    expect(areas("area:b", -50).hints.areas).toEqual(["b", "a"]);
    expect(areas("area:b", -50).ops).toEqual([]);
    expect(areas("area:a", 900).hints.areas).toEqual(["b", "a"]);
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
    const r = dropNode(d, toGraph(d), pos, { areas: ["b", "a"], nodes: {} }, "area:a2", { x: 0, y: 150 }, { x: 10, y: 50 })!;
    expect(r.ops).toEqual([]);
    expect(r.hints.areas).toEqual(["b", "a", "a2", "a1"]);
  });

  describe("moving an area into another frame", () => {
    // a holds a1 (which holds a11) and a2; b is to the right and holds b1.
    const d = {
      areas: [
        { id: "a" },
        { id: "a1", parent: "a" },
        { id: "a11", parent: "a1" },
        { id: "a2", parent: "a" },
        { id: "b" },
        { id: "b1", parent: "b" },
      ],
      devices: [{ id: "x" }],
    };
    const g = toGraph(d);
    const pos = new Map([
      ["area:a", box(0, 0, 600, 400)],
      ["area:a1", box(20, 40, 250, 300)],
      ["area:a11", box(20, 40, 150, 150)],
      ["area:a2", box(300, 40, 250, 300)],
      ["area:b", box(700, 0, 600, 400)],
      ["area:b1", box(300, 40, 250, 300)],
      ["area:?", box(0, 500, 200, 200)],
      ["device:x", box(20, 40)],
    ]);
    const move = (key: string, at: Point, pointer: Point, hints = emptyHints()) => dropNode(d, g, pos, hints, key, at, pointer)!;
    const parentOf = (r: { ops: DocOp[] }, i: number) => (applyOps(d, r.ops) as typeof d).areas[i]!.parent;

    it("sets the parent to the frame under the pointer, placed among its frames by the left edge", () => {
      const r = move("area:a2", { x: 720, y: 200 }, { x: 750, y: 20 });
      expect(parentOf(r, 3)).toBe("b");
      expect(r.hints.areas).toEqual(["a2", "b1"]);
      expect(r.marker.frame).toBe("area:b");
    });

    it("goes into the innermost frame", () => {
      const r = move("area:b1", { x: 50, y: 100 }, { x: 60, y: 100 });
      expect(parentOf(r, 5)).toBe("a11");
      expect(r.hints.areas).toEqual(["b1"]);
    });

    it("removes the parent outside every frame, and in the unassigned frame", () => {
      const out = move("area:a1", { x: -300, y: 200 }, { x: -280, y: 20 });
      expect((applyOps(d, out.ops) as typeof d).areas[1]).toEqual({ id: "a1" });
      expect(out.hints.areas).toEqual(["a1", "a", "b"]);
      expect(out.marker.frame).toBeNull();
      expect(parentOf(move("area:a1", { x: 20, y: 600 }, { x: 50, y: 600 }), 1)).toBeUndefined();
    });

    it("cannot go into itself or a frame inside it", () => {
      // Over a11 (inside a1) and over a1's own place: a1 stays in a.
      expect(move("area:a1", { x: 40, y: 100 }, { x: 60, y: 100 }).ops).toEqual([]);
      expect(move("area:a1", { x: 40, y: 300 }, { x: 200, y: 300 }).ops).toEqual([]);
    });

    it("keeps the order of the frames it left", () => {
      const r = move("area:a2", { x: 1250, y: 200 }, { x: 1250, y: 20 }, { areas: ["a2", "a1", "b1"], nodes: {} });
      expect(r.hints.areas).toEqual(["a1", "b1", "a2"]);
    });
  });

  describe("a loose ? / ×", () => {
    // A ? in area a, right of t on the second row; a × at the top, right of the clouds.
    const g = toGraph(doc, ["loose:unknown:1", "loose:none:2"], { "loose:unknown:1": "a" });
    const pos = new Map([...positions, ["loose:unknown:1", box(160, 200, 40, 40)], ["loose:none:2", box(400, 12, 40, 40)]]);
    const move = (key: string, x: number, y: number) => dropNode(doc, g, pos, emptyHints(), key, { x, y })!;

    it("is lined up with the devices of its frame", () => {
      // Left of r on the first row (absolute y 260..332).
      const r = move("loose:unknown:1", 10, 296);
      expect(r.ops).toEqual([]);
      expect(r.loose).toBeUndefined();
      expect(r.hints.nodes).toEqual({
        "loose:unknown:1": { order: 0, layer: 0 },
        "device:r": { order: 1, layer: 0 },
        "device:s": { order: 2, layer: 0 },
        "device:t": { order: 3, layer: 1 },
      });
    });

    it("goes into the frame it is dropped in, or to the top outside every frame", () => {
      const into = move("loose:none:2", 650, 296);
      expect(into.loose).toEqual({ key: "loose:none:2", area: "b" });
      expect(into.marker.frame).toBe("area:b");
      expect(into.hints.nodes).toMatchObject({ "device:u": { layer: 0 }, "loose:none:2": { layer: 0 } });
      // Out of a, at the top: lined up with the clouds and the other loose ones.
      const out = move("loose:unknown:1", 600, 30);
      expect(out.loose).toEqual({ key: "loose:unknown:1", area: undefined });
      expect(out.marker.frame).toBeNull();
      expect(out.hints.nodes).toEqual({
        "cloud:c1": { order: 0, layer: 0 },
        "cloud:c2": { order: 1, layer: 0 },
        "loose:none:2": { order: 2, layer: 0 },
        "loose:unknown:1": { order: 3, layer: 0 },
      });
    });

    it("is kept in the rows when a device is dragged", () => {
      expect(dropNode(doc, g, pos, emptyHints(), "device:t", { x: 300, y: 296 })!.hints.nodes).toMatchObject({
        "loose:unknown:1": { layer: 1 },
      });
    });
  });

  it("does not move a ?", () => {
    const d = { devices: [{ id: "r" }], links: [{ endpoints: [{ device: "r", interface: "e" }, { unknown: true }] }] };
    const pos = new Map([["device:r", box(0, 0)], ["unknown:r/e", box(0, 100, 40, 40)]]);
    expect(dropNode(d, toGraph(d), pos, emptyHints(), "unknown:r/e", { x: 0, y: 0 })).toBeNull();
  });
});

describe("frameNear", () => {
  const doc = { areas: [{ id: "a" }, { id: "a1", parent: "a" }, { id: "b" }] };
  const g = toGraph(doc);
  const pos = new Map([
    ["area:a", box(0, 0, 400, 300)],
    ["area:a1", box(20, 40, 200, 200)],
    ["area:b", box(600, 0, 200, 200)],
  ]);

  it("is the innermost frame at the point", () => {
    expect(frameNear(g, pos, { x: 100, y: 100 }, 40)).toBe("area:a1");
    expect(frameNear(g, pos, { x: 300, y: 100 }, 40)).toBe("area:a");
  });

  it("else the nearest frame within the distance, else none", () => {
    expect(frameNear(g, pos, { x: 100, y: 330 }, 40)).toBe("area:a");
    expect(frameNear(g, pos, { x: 590, y: 100 }, 40)).toBe("area:b");
    expect(frameNear(g, pos, { x: 100, y: 360 }, 40)).toBeNull();
    expect(frameNear(g, pos, { x: 100, y: 330 }, 0)).toBeNull();
  });
});

describe("freezeHints", () => {
  it("keeps the rows and order of every frame (and the top) and the order of the frames, as they are seen", () => {
    const g = toGraph(doc, ["loose:none:1"], { "loose:none:1": "a" });
    const pos = new Map([...positions, ["loose:none:1", box(300, 60, 40, 40)]]);
    const hints = freezeHints(g, pos, { areas: ["gone"], nodes: { "device:gone": { order: 3 } } });
    expect(hints.nodes).toEqual({
      "device:gone": { order: 3 },
      // a: r, s and the × on the first row, t below.
      "device:r": { order: 0, layer: 0 },
      "device:s": { order: 1, layer: 0 },
      "loose:none:1": { order: 2, layer: 0 },
      "device:t": { order: 3, layer: 1 },
      "device:u": { order: 0, layer: 0 },
      "cloud:c1": { order: 0, layer: 0 },
      "cloud:c2": { order: 1, layer: 0 },
    });
    expect(hints.areas).toEqual(["gone", "a", "b"]);
  });

  it("orders frames among their siblings", () => {
    const d = { areas: [{ id: "a" }, { id: "a1", parent: "a" }, { id: "a2", parent: "a" }, { id: "b" }] };
    const pos = new Map([
      ["area:a", box(500, 0, 400, 300)],
      ["area:a1", box(220, 40, 100, 100)],
      ["area:a2", box(20, 40, 100, 100)],
      ["area:b", box(0, 0, 200, 200)],
    ]);
    expect(freezeHints(toGraph(d), pos, { areas: [], nodes: {} }).areas).toEqual(["b", "a", "a2", "a1"]);
  });
});
