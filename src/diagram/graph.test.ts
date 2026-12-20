import { describe, expect, it } from "vitest";
import { containerOf, framesOf, toGraph, UNASSIGNED } from "./graph";

describe("toGraph: areas", () => {
  it("nests areas by `parent`, listing parents before their children", () => {
    const g = toGraph({
      areas: [{ id: "floor", parent: "bldg" }, { id: "bldg", parent: "campus" }, { id: "campus", name: "本社" }],
      devices: [{ id: "r", area: "floor" }],
    });
    expect(g.areas.map((a) => [a.key, a.parent, a.label])).toEqual([
      ["area:campus", undefined, "本社"],
      ["area:bldg", "area:campus", "bldg"],
      ["area:floor", "area:bldg", "floor"],
    ]);
    expect(containerOf(g, "device:r")).toBe("area:floor");
    expect(framesOf(g, "device:r")).toEqual(["area:floor", "area:bldg", "area:campus"]);
  });

  it("draws an area at the top when its parent is not an area or the parents loop (R-8, A-1)", () => {
    const g = toGraph({
      areas: [
        { id: "a", parent: "b" },
        { id: "b", parent: "a" },
        { id: "c", parent: "a" },
        { id: "d", parent: "nowhere" },
        { id: "e", parent: "e" },
      ],
    });
    expect(Object.fromEntries(g.areas.map((a) => [a.key, a.parent]))).toEqual({
      "area:a": undefined,
      "area:b": undefined,
      // c is not in the loop: it stays in a.
      "area:c": "area:a",
      "area:d": undefined,
      "area:e": undefined,
    });
  });

  it("puts devices without a known area in the unassigned frame", () => {
    const g = toGraph({ areas: [{ id: "a" }], devices: [{ id: "r", area: "x" }, { id: "s" }] });
    expect(g.areas.map((a) => a.key)).toEqual(["area:a", UNASSIGNED]);
    expect(g.nodes.map((n) => containerOf(g, n.key))).toEqual([UNASSIGNED, UNASSIGNED]);
  });

  it("labels elements by name, else by id", () => {
    const g = toGraph({ devices: [{ id: "r", name: "Router" }, { id: "s" }], clouds: [{ id: "c" }] });
    expect(g.nodes.map((n) => ("label" in n ? n.label : undefined))).toEqual(["Router", "s", "c"]);
  });
});

describe("toGraph: endpoints", () => {
  it("draws `{ none: true }` as a × next to the device, and ports by interface id", () => {
    const g = toGraph({
      areas: [{ id: "a" }],
      devices: [{ id: "r", area: "a", interfaces: [{ id: "ge0", name: "GigabitEthernet0" }] }],
      links: [{ type: "cable", endpoints: [{ device: "r", interface: "ge0" }, { none: true }] }],
    });
    expect(g.nodes.find((n) => n.key === "none:r/ge0")).toMatchObject({ kind: "none", link: 0, end: 1, parent: "area:a" });
    expect(g.nodes.find((n) => n.key === "device:r")).toMatchObject({ ports: ["ge0"], portLabels: { ge0: "GigabitEthernet0" } });
    expect(g.edges[0]).toMatchObject({ source: "device:r", target: "none:r/ge0", sourcePort: "ge0" });
  });

  it("labels ports by the interface name, else by id (the first interface with the id)", () => {
    const g = toGraph({
      devices: [
        {
          id: "r",
          interfaces: [{ id: "ge0", name: "GigabitEthernet0" }, { id: "ge1" }, { id: "ge0", name: "dup" }, { id: "ge2", name: "" }],
        },
      ],
      links: [
        { endpoints: [{ device: "r", interface: "ge0" }, { unknown: true }] },
        { endpoints: [{ device: "r", interface: "ge1" }, { unknown: true }] },
        { endpoints: [{ device: "r", interface: "ge2" }, { unknown: true }] },
        { endpoints: [{ device: "r", interface: "undeclared" }, { unknown: true }] },
      ],
    });
    expect(g.nodes.find((n) => n.key === "device:r")).toMatchObject({
      ports: ["ge0", "ge1", "ge2", "undeclared"],
      portLabels: { ge0: "GigabitEthernet0", ge1: "ge1", ge2: "ge2", undeclared: "undeclared" },
    });
  });

  it("puts a loose ? / × in the area it was put in, else at the top", () => {
    const g = toGraph({ areas: [{ id: "a" }] }, ["loose:unknown:1", "loose:none:2", "loose:none:3"], {
      "loose:unknown:1": "a",
      "loose:none:3": "gone",
    });
    expect(g.nodes.map((n) => [n.key, containerOf(g, n.key)])).toEqual([
      ["loose:unknown:1", "area:a"],
      ["loose:none:2", undefined],
      ["loose:none:3", undefined],
    ]);
  });

  it("shows loose ? and × from the parts list", () => {
    const g = toGraph({}, ["loose:unknown:1", "loose:none:2"]);
    expect(g.nodes.map((n) => [n.key, n.kind])).toEqual([
      ["loose:unknown:1", "unknown"],
      ["loose:none:2", "none"],
    ]);
  });
});
