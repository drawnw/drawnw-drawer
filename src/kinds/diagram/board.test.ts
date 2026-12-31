import { describe, expect, it } from "vitest";
import { kindOf } from "@/kinds";

const kind = kindOf("diagram")!;
const board = (facts: unknown, loose = { keys: [] as string[], areas: {} }) => kind.board(kind.graph(facts, loose, { memberships: [], taps: [] }));

// hq holds hq-1f; the router is in hq-1f, the server has no area; a cloud; a "?" and a "×".
const FACTS = {
  areas: [{ id: "hq-1f", parent: "hq" }, { id: "hq" }],
  devices: [
    { id: "rt", area: "hq-1f", role: "router" },
    { id: "sv", role: "server" },
  ],
  clouds: [{ id: "inet" }],
  links: [
    { type: "carrier", endpoints: [{ device: "rt", interface: "wan" }, { cloud: "inet" }] },
    { type: "cable", endpoints: [{ device: "rt", interface: "e1" }, { none: true }] },
    { type: "cable", endpoints: [{ unknown: true }, { device: "rt", interface: "e0" }] },
    { type: "cable", endpoints: [{ device: "rt", interface: "e2" }, { device: "gone", interface: "x" }] },
  ],
};

describe("kind diagram: the board", () => {
  it("lists the frames, parents first, and the unassigned frame for devices without an area", () => {
    expect(board(FACTS).frames).toEqual([
      { key: "area:hq", parent: null },
      { key: "area:hq-1f", parent: "area:hq" },
      { key: "frame:unassigned", parent: null },
    ]);
  });

  it("lists the items in the spec's element order (P-4), each with its frame", () => {
    const b = board(FACTS, { keys: ["loose:unknown:1"], areas: { "loose:unknown:1": "hq" } });
    expect(b.items.map((i) => [i.key, i.kind, i.frame])).toEqual([
      // Areas as written, the unassigned frame last.
      ["area:hq-1f", "area", "area:hq"],
      ["area:hq", "area", null],
      ["frame:unassigned", "area", null],
      ["device:rt", "device", "area:hq-1f"],
      ["device:sv", "device", "frame:unassigned"],
      ["cloud:inet", "cloud", null],
      // "?" / "×" / missing ends in the order of the links, next to the device at the other end.
      ["none:rt/e1", "none", "area:hq-1f"],
      ["unknown:rt/e0", "unknown", "area:hq-1f"],
      ["missing@3/1", "missing", "area:hq-1f"],
      ["loose:unknown:1", "unknown", "area:hq"],
    ]);
  });

  it("gives ids and roles, the device at the other end of a ? / ×, and marks the loose ones", () => {
    const b = board(FACTS, { keys: ["loose:none:2"], areas: {} });
    const item = (key: string) => b.items.find((i) => i.key === key);
    expect(item("device:rt")).toMatchObject({ id: "rt", role: "router" });
    expect(item("area:hq")).toMatchObject({ id: "hq" });
    expect(item("frame:unassigned")?.id).toBeUndefined();
    expect(item("unknown:rt/e0")).toMatchObject({ anchor: "device:rt" });
    expect(item("unknown:rt/e0")?.loose).toBeUndefined();
    expect(item("loose:none:2")).toMatchObject({ loose: true, frame: null });
    expect(item("loose:none:2")?.anchor).toBeUndefined();
  });

  it("gives the links with their type, and how far each item is from a cloud", () => {
    const b = board(FACTS);
    expect(b.links[0]).toEqual({ key: "link:0", type: "carrier", source: "device:rt", target: "cloud:inet" });
    expect(b.depth["cloud:inet"]).toBe(0);
    expect(b.depth["device:rt"]).toBe(1);
    expect(b.depth["unknown:rt/e0"]).toBe(2);
  });
});

describe("kinds", () => {
  it("knows diagram and bus", () => {
    expect(kindOf("diagram")).toBeDefined();
    expect(kindOf("bus")).toBeDefined();
    expect(kindOf("rack")).toBeUndefined();
    expect(kindOf("toString")).toBeUndefined();
  });
});

describe("segments of devices (for the regions, S-5)", () => {
  it("are those their interfaces belong to by their addresses, as drawnw-core found them", () => {
    const facts = { devices: [{ id: "r", interfaces: [{ id: "e0" }, { id: "e1" }] }, { id: "s" }] };
    const graph = kind.graph(facts, { keys: [], areas: {} }, {
      memberships: [
        { interface: "/devices/0/interfaces/0", segment: "lan", candidates: ["lan"] },
        { interface: "/devices/0/interfaces/1", candidates: ["a", "b"] },
      ],
      taps: [],
    });
    const node = (key: string) => graph.nodes.find((n) => n.key === key);
    expect(node("device:r")).toMatchObject({ segments: ["lan"] });
    expect(node("device:s")).not.toHaveProperty("segments");
  });
});
