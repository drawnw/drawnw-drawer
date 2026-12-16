import { describe, expect, it } from "vitest";
import { toGraph } from "@/diagram/graph";
import { distances, downward } from "./orient";

const ep = (device: string, i: string) => ({ device, interface: i });

describe("distances", () => {
  it("counts hops from the clouds, whatever order the endpoints are written in", () => {
    const g = toGraph({
      sites: [{ id: "a" }],
      clouds: [{ id: "c" }],
      devices: [{ id: "sw", site: "a" }, { id: "rt", site: "a" }],
      links: [
        { type: "cable", endpoints: [ep("sw", "e0"), ep("rt", "lan")] },
        { type: "carrier", endpoints: [ep("rt", "wan"), { cloud: "c" }] },
      ],
    });
    expect(Object.fromEntries(distances(g))).toEqual({ "cloud:c": 0, "device:rt": 1, "device:sw": 2 });
  });

  it("starts a group without a cloud from its most outward role, else the first written", () => {
    const g = toGraph({
      devices: [{ id: "ap", role: "ap" }, { id: "sw", role: "l2switch" }, { id: "rt", role: "router" }, { id: "x" }, { id: "y" }],
      links: [
        { type: "cable", endpoints: [ep("ap", "e0"), ep("sw", "e0")] },
        { type: "cable", endpoints: [ep("sw", "e1"), ep("rt", "e0")] },
        { type: "cable", endpoints: [ep("y", "e0"), ep("x", "e0")] },
      ],
    });
    const d = distances(g);
    expect([d.get("device:rt"), d.get("device:sw"), d.get("device:ap")]).toEqual([0, 1, 2]);
    expect([d.get("device:x"), d.get("device:y")]).toEqual([0, 1]);
  });
});

describe("downward", () => {
  const dist = new Map([["a", 2], ["b", 1]]);
  it("puts the nearer end first, and follows layer hints when both ends have one", () => {
    expect(downward("a", "b", dist, () => undefined)).toEqual(["b", "a"]);
    expect(downward("a", "b", dist, (k) => (k === "a" ? 0 : 1))).toEqual(["a", "b"]);
    expect(downward("a", "c", new Map(), () => undefined)).toEqual(["a", "c"]);
  });
});
