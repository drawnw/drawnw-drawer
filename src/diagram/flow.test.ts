import { memberships, taps } from "@drawnw/core";
import { describe, expect, it } from "vitest";
// The input is made by the diagram kind, as usecase/scene makes it.
// eslint-disable-next-line no-restricted-imports
import { bus } from "@/kinds/bus";
// eslint-disable-next-line no-restricted-imports
import { diagram } from "@/kinds/diagram";
import type { Box } from "@/shared/grid";
import type { Scene } from "@/shared/scene";
import { focusOf, laneOf, toFlow } from "./flow";

/** A scene of `doc` with boxes given relative to their frames (as React Flow has them). */
function sceneOf(doc: unknown, relative: Map<string, Box>, kind = diagram): Scene {
  const graph = kind.graph(doc, { keys: [], areas: {} }, { memberships: memberships(doc), taps: taps(doc) });
  const board = kind.board(graph);
  const frameOf = new Map<string, string | null>([...board.frames.map((f) => [f.key, f.parent] as const), ...board.items.map((i) => [i.key, i.frame] as const)]);
  const abs = (key: string): Box | undefined => {
    const b = relative.get(key);
    if (!b) return undefined;
    const f = frameOf.get(key) ?? null;
    const p = f !== null ? abs(f) : undefined;
    return p ? { ...b, x: b.x + p.x, y: b.y + p.y } : b;
  };
  const coords = Object.fromEntries([...relative.keys()].flatMap((k) => (abs(k) ? [[k, abs(k)!]] : [])));
  return {
    view: "v",
    graph,
    board,
    items: new Set(board.items.map((i) => i.key)),
    links: new Set(board.links.map((l) => l.key)),
    grid: {},
    auto: [],
    sides: {},
    coords,
    lanePx: 12,
  };
}

describe("toFlow", () => {
  const doc = {
    areas: [{ id: "a", name: "A" }],
    devices: [
      { id: "r", area: "a" },
      { id: "s", area: "a" },
    ],
    clouds: [{ id: "c", name: "C" }],
    links: [
      { type: "cable", endpoints: [{ device: "r", interface: "e0" }, { device: "s", interface: "e1" }] },
      { type: "carrier", endpoints: [{ device: "r", interface: "wan" }, { cloud: "c" }] },
    ],
  };
  const pos = new Map([
    ["area:a", { x: 0, y: 200, width: 300, height: 300 }],
    ["device:r", { x: 10, y: 40, width: 96, height: 72 }],
    ["device:s", { x: 10, y: 160, width: 96, height: 72 }],
    ["cloud:c", { x: 0, y: 0, width: 120, height: 64 }],
  ]);

  it("nests devices in their area and puts ports on the side facing the other end", () => {
    const { nodes, edges } = toFlow(sceneOf(doc, pos));
    const r = nodes.find((n) => n.id === "device:r")!;
    expect(r.parentId).toBe("area:a");
    expect(r.data).toMatchObject({ ports: [{ name: "e0", side: "bottom" }, { name: "wan", side: "top" }] });
    expect(nodes.find((n) => n.id === "device:s")!.data).toMatchObject({ ports: [{ name: "e1", side: "top" }] });
    expect(edges[1]).toMatchObject({ source: "device:r", sourceHandle: "p:wan", target: "cloud:c", targetHandle: "s:bottom" });
  });

  it("labels a port by its interface's name, keeping the id as the handle", () => {
    const named = { ...doc, devices: [{ ...doc.devices[0], interfaces: [{ id: "wan", name: "GigabitEthernet0/0" }] }, doc.devices[1]] };
    const { nodes, edges } = toFlow(sceneOf(named, pos));
    expect(nodes.find((n) => n.id === "device:r")!.data).toMatchObject({
      ports: [{ name: "e0", label: "e0" }, { name: "wan", label: "GigabitEthernet0/0" }],
    });
    expect(edges[1]).toMatchObject({ sourceHandle: "p:wan" });
  });

  it("leaves out nodes that are not laid out yet", () => {
    expect(toFlow(sceneOf(doc, new Map())).nodes).toEqual([]);
  });

  it("carries the cable's label to the line, and leaves out an empty one", () => {
    const labelled = {
      ...doc,
      links: [
        { ...doc.links[0], label: "HQ-0001" },
        { ...doc.links[1], label: "" },
      ],
    };
    const { edges } = toFlow(sceneOf(labelled, pos));
    expect(edges.map((e) => e.data?.label)).toEqual(["HQ-0001", undefined]);
  });

  it("puts ports on the left and right when the other end is on the same row", () => {
    const beside = new Map([
      ["area:a", { x: 0, y: 200, width: 300, height: 300 }],
      ["device:r", { x: 10, y: 40, width: 96, height: 72 }],
      ["device:s", { x: 150, y: 40, width: 96, height: 72 }],
      ["cloud:c", { x: 0, y: 0, width: 120, height: 64 }],
    ]);
    const { nodes } = toFlow(sceneOf(doc, beside));
    expect(nodes.find((n) => n.id === "device:r")!.data).toMatchObject({ ports: [{ name: "e0", side: "right" }, { name: "wan", side: "top" }] });
    expect(nodes.find((n) => n.id === "device:s")!.data).toMatchObject({ ports: [{ name: "e1", side: "left" }] });
  });

  it("orders the ports on a side by where their lines go", () => {
    const fan = {
      areas: [{ id: "a" }],
      devices: [{ id: "core", area: "a" }, { id: "l", area: "a" }, { id: "r", area: "a" }],
      links: [
        { type: "cable", endpoints: [{ device: "core", interface: "ge1" }, { device: "r", interface: "e0" }] },
        { type: "cable", endpoints: [{ device: "core", interface: "ge2" }, { device: "l", interface: "e0" }] },
      ],
    };
    const p = new Map([
      ["area:a", { x: 0, y: 0, width: 400, height: 300 }],
      ["device:core", { x: 150, y: 40, width: 96, height: 72 }],
      ["device:l", { x: 10, y: 180, width: 96, height: 72 }],
      ["device:r", { x: 290, y: 180, width: 96, height: 72 }],
    ]);
    const core = toFlow(sceneOf(fan, p)).nodes.find((n) => n.id === "device:core")!;
    expect(core.data).toMatchObject({ ports: [{ name: "ge2", side: "bottom" }, { name: "ge1", side: "bottom" }] });
  });
});

describe("laneOf", () => {
  const down = (key: string, from: number, to: number, y = 0, h = 100) => ({
    key,
    s: { side: "bottom" as const, x: from, y },
    t: { side: "top" as const, x: to, y: y + h },
  });

  it("spreads lines whose horizontal parts would lie on each other, without crossing them", () => {
    // From one node, ports at 0, 10, 20: two going right (to 200, 300), one going left.
    const lanes = laneOf([down("a", 10, 200), down("b", 20, 300), down("c", 0, -100)]);
    // Going right, the one starting further right turns higher (the other passes under its turn).
    expect(lanes.get("b")!.offset).toBeLessThan(lanes.get("a")!.offset);
    expect(lanes.get("a")).toMatchObject({ of: 2 });
    // The one going left touches neither: alone, in the middle.
    expect(lanes.get("c")).toEqual({ offset: 0, of: 1 });
  });

  it("counts a line going up like one going down", () => {
    const up = { key: "u", s: { side: "top" as const, x: 300, y: 100 }, t: { side: "bottom" as const, x: 20, y: 0 } };
    const lanes = laneOf([up, down("d", 10, 200)]);
    expect(lanes.get("u")!.of).toBe(2);
  });

  it("gives no lane to lines between other rows, nearly in line, or not going down", () => {
    const side = { key: "s", s: { side: "right" as const, x: 0, y: 50 }, t: { side: "left" as const, x: 200, y: 50 } };
    const lanes = laneOf([down("a", 0, 200), down("b", 0, 200, 300), down("c", 100, 104), side]);
    expect(lanes.get("a")).toEqual({ offset: 0, of: 1 });
    expect(lanes.get("b")).toEqual({ offset: 0, of: 1 });
    expect(lanes.has("c")).toBe(false);
    expect(lanes.has("s")).toBe(false);
  });
});

describe("toFlow lanes", () => {
  it("puts lines from one device to two others below in two lanes", () => {
    const doc = {
      devices: [{ id: "c" }, { id: "s1" }, { id: "s2" }],
      links: [
        { type: "cable", endpoints: [{ device: "c", interface: "p1" }, { device: "s1", interface: "up" }] },
        { type: "cable", endpoints: [{ device: "c", interface: "p2" }, { device: "s2", interface: "up" }] },
      ],
    };
    const pos = new Map([
      ["frame:unassigned", { x: 0, y: 0, width: 800, height: 600 }],
      ["device:c", { x: 100, y: 40, width: 96, height: 84 }],
      ["device:s1", { x: 300, y: 300, width: 96, height: 84 }],
      ["device:s2", { x: 500, y: 300, width: 96, height: 84 }],
    ]);
    const { edges } = toFlow(sceneOf(doc, pos));
    // p2 (right of p1) goes further right: it turns higher.
    expect(edges.map((e) => e.data?.lane)).toEqual([
      { offset: 0.5, of: 2 },
      { offset: -0.5, of: 2 },
    ]);
  });
});

describe("focusOf", () => {
  const edges = [
    { id: "link:0", source: "device:c", target: "device:a" },
    { id: "link:1", source: "device:b", target: "device:c" },
    { id: "link:2", source: "device:a", target: "device:b" },
  ];

  it("picks out a node's lines and the nodes at their other ends", () => {
    expect(focusOf(edges, "device:c")).toEqual({ lines: new Set(["link:0", "link:1"]), nodes: new Set(["device:a", "device:b"]) });
  });

  it("picks out a selected line and its two ends", () => {
    expect(focusOf(edges, "link:2")).toEqual({ lines: new Set(["link:2"]), nodes: new Set(["device:a", "device:b"]) });
  });

  it("picks out nothing for nothing, or for what has no lines", () => {
    expect(focusOf(edges, null)).toBeNull();
    expect(focusOf(edges, "area:x")).toBeNull();
  });
});

describe("toFlow, kind bus", () => {
  const doc = {
    areas: [{ id: "a", name: "A" }],
    devices: [
      { id: "r", area: "a", interfaces: [{ id: "e0", ipv4: "10.0.0.1" }] },
      { id: "w", interfaces: [{ id: "p1", ipv4: "10.0.0.20" }] },
    ],
    segments: [{ id: "s", areas: ["a"], name: "S", vlan: 10, ipv4: "10.0.0.0/24" }],
  };
  const pos = new Map([
    ["device:r", { x: 100, y: 0, width: 96, height: 84 }],
    ["segment:s", { x: 0, y: 140, width: 400, height: 32 }],
    ["device:w", { x: 260, y: 230, width: 96, height: 84 }],
  ]);
  const { nodes, edges } = toFlow(sceneOf(doc, pos, bus));

  it("draws the bus with its head, and a device with its area", () => {
    expect(nodes.find((n) => n.id === "segment:s")).toMatchObject({ type: "segment", data: { label: "S", detail: ["VLAN 10", "10.0.0.0/24"] }, width: 400 });
    expect(nodes.find((n) => n.id === "device:r")!.data).toMatchObject({ area: "A", ports: [{ name: "e0", side: "bottom" }] });
    expect(nodes.find((n) => n.id === "device:w")!.data).not.toHaveProperty("area");
    expect(nodes.find((n) => n.id === "device:w")!.data).toMatchObject({ ports: [{ name: "p1", side: "top" }] });
  });

  it("draws a line from each port to the bus's middle, with its host addresses; no lanes", () => {
    expect(edges.map((e) => [e.id, e.type, e.source, e.sourceHandle, e.target, e.data?.addresses, e.data?.busY, e.data?.lane])).toEqual([
      ["tap:0", "tap", "device:r", "p:e0", "segment:s", [".1"], 156, undefined],
      ["tap:1", "tap", "device:w", "p:p1", "segment:s", [".20"], 156, undefined],
    ]);
  });
});
