import { expect, it } from "vitest";
import { toGraph } from "@/diagram/graph";
import { emptyHints } from "./hints";
import { predictSides } from "./sides";

const ep = (device: string, i: string) => ({ device, interface: i });
const doc = {
  areas: [{ id: "a" }],
  clouds: [{ id: "c" }],
  devices: [{ id: "sw", area: "a" }, { id: "rt", area: "a" }, { id: "x", area: "a" }],
  links: [
    { type: "cable", endpoints: [ep("sw", "e0"), ep("rt", "lan")] },
    { type: "cable", endpoints: [{ cloud: "c" }, ep("rt", "wan")] },
    { type: "cable", endpoints: [ep("sw", "e1"), ep("x", "e0")] },
  ],
};

it("puts ports towards the cloud on top, away from it at the bottom", () => {
  const sides = Object.fromEntries(predictSides(toGraph(doc), emptyHints()));
  expect(sides).toMatchObject({ "device:rt#wan": "top", "device:rt#lan": "bottom", "device:sw#e0": "top", "device:sw#e1": "bottom", "device:x#e0": "top" });
});

it("puts ports beside when the ends are dragged onto the same row", () => {
  const hints = { areas: [], nodes: { "device:sw": { order: 1, layer: 1 }, "device:x": { order: 0, layer: 1 }, "device:rt": { order: 0, layer: 0 } } };
  const sides = Object.fromEntries(predictSides(toGraph(doc), hints));
  expect(sides).toMatchObject({ "device:sw#e1": "left", "device:x#e0": "right", "device:sw#e0": "top" });
});
