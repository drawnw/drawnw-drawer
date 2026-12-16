import { describe, expect, it } from "vitest";
import { toGraph } from "./graph";
import { toFlow } from "./flow";

describe("toFlow", () => {
  const doc = {
    sites: [{ id: "a", name: "A" }],
    devices: [
      { id: "r", site: "a" },
      { id: "s", site: "a" },
    ],
    clouds: [{ id: "c", name: "C" }],
    links: [
      { type: "cable", endpoints: [{ device: "r", interface: "e0" }, { device: "s", interface: "e1" }] },
      { type: "carrier", endpoints: [{ device: "r", interface: "wan" }, { cloud: "c" }] },
    ],
  };
  const pos = new Map([
    ["site:a", { x: 0, y: 200, width: 300, height: 300 }],
    ["device:r", { x: 10, y: 40, width: 96, height: 72 }],
    ["device:s", { x: 10, y: 160, width: 96, height: 72 }],
    ["cloud:c", { x: 0, y: 0, width: 120, height: 64 }],
  ]);

  it("nests devices in their site and puts ports on the side facing the other end", () => {
    const { nodes, edges } = toFlow(toGraph(doc), pos);
    const r = nodes.find((n) => n.id === "device:r")!;
    expect(r.parentId).toBe("site:a");
    expect(r.data).toMatchObject({ ports: [{ name: "e0", side: "bottom" }, { name: "wan", side: "top" }] });
    expect(nodes.find((n) => n.id === "device:s")!.data).toMatchObject({ ports: [{ name: "e1", side: "top" }] });
    expect(edges[1]).toMatchObject({ source: "device:r", sourceHandle: "p:wan", target: "cloud:c", targetHandle: "s:bottom" });
  });

  it("leaves out nodes that are not laid out yet", () => {
    expect(toFlow(toGraph(doc), new Map()).nodes).toEqual([]);
  });

  it("carries the cable's label to the line, and leaves out an empty one", () => {
    const labelled = {
      ...doc,
      links: [
        { ...doc.links[0], label: "HQ-0001" },
        { ...doc.links[1], label: "" },
      ],
    };
    const { edges } = toFlow(toGraph(labelled), pos);
    expect(edges.map((e) => e.data?.label)).toEqual(["HQ-0001", undefined]);
  });

  it("puts ports on the left and right when the other end is on the same row", () => {
    const beside = new Map([
      ["site:a", { x: 0, y: 200, width: 300, height: 300 }],
      ["device:r", { x: 10, y: 40, width: 96, height: 72 }],
      ["device:s", { x: 150, y: 40, width: 96, height: 72 }],
      ["cloud:c", { x: 0, y: 0, width: 120, height: 64 }],
    ]);
    const { nodes } = toFlow(toGraph(doc), beside);
    expect(nodes.find((n) => n.id === "device:r")!.data).toMatchObject({ ports: [{ name: "e0", side: "right" }, { name: "wan", side: "top" }] });
    expect(nodes.find((n) => n.id === "device:s")!.data).toMatchObject({ ports: [{ name: "e1", side: "left" }] });
  });

  it("orders the ports on a side by where their lines go", () => {
    const fan = {
      sites: [{ id: "a" }],
      devices: [{ id: "core", site: "a" }, { id: "l", site: "a" }, { id: "r", site: "a" }],
      links: [
        { type: "cable", endpoints: [{ device: "core", interface: "ge1" }, { device: "r", interface: "e0" }] },
        { type: "cable", endpoints: [{ device: "core", interface: "ge2" }, { device: "l", interface: "e0" }] },
      ],
    };
    const p = new Map([
      ["site:a", { x: 0, y: 0, width: 400, height: 300 }],
      ["device:core", { x: 150, y: 40, width: 96, height: 72 }],
      ["device:l", { x: 10, y: 180, width: 96, height: 72 }],
      ["device:r", { x: 290, y: 180, width: 96, height: 72 }],
    ]);
    const core = toFlow(toGraph(fan), p).nodes.find((n) => n.id === "device:core")!;
    expect(core.data).toMatchObject({ ports: [{ name: "ge2", side: "bottom" }, { name: "ge1", side: "bottom" }] });
  });
});
