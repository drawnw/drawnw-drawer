import { describe, expect, it } from "vitest";
import { renameHints, splitLooseHints, withLooseHints } from "./hints";

describe("renameHints", () => {
  const hints = { areas: ["b", "a"], nodes: { "device:r": { order: 1, layer: 1 }, "cloud:c": { order: 0 } } };

  it("moves a device's or cloud's hint to its new id", () => {
    expect(renameHints(hints, "device", "r", "r2", true).nodes).toEqual({ "device:r2": { order: 1, layer: 1 }, "cloud:c": { order: 0 } });
    expect(renameHints(hints, "cloud", "c", "inet", true).nodes).toEqual({ "device:r": { order: 1, layer: 1 }, "cloud:inet": { order: 0 } });
  });

  it("keeps an area's place in the area order", () => {
    expect(renameHints(hints, "area", "b", "b2", true).areas).toEqual(["b2", "a"]);
  });

  it("drops the hint when the new id is shared, and leaves elements without hints alone", () => {
    expect(renameHints(hints, "device", "r", "s", false).nodes).toEqual({ "cloud:c": { order: 0 } });
    expect(renameHints(hints, "area", "b", "a", false).areas).toEqual(["a"]);
    expect(renameHints(hints, "device", "x", "y", true)).toBe(hints);
  });
});

describe("loose hints", () => {
  it("splits off the hints of the loose ? / × (never saved), and merges them back for the layout", () => {
    const hints = { areas: ["a"], nodes: { "device:r": { order: 0 }, "loose:unknown:1": { order: 1, layer: 0 } } };
    const { document, loose } = splitLooseHints(hints);
    expect(document).toEqual({ areas: ["a"], nodes: { "device:r": { order: 0 } } });
    expect(loose).toEqual({ "loose:unknown:1": { order: 1, layer: 0 } });
    expect(withLooseHints(document, loose)).toEqual(hints);
    expect(withLooseHints(document, {})).toBe(document);
  });
});

describe("renameHints for areas", () => {
  it("moves an area's row hint to its new id, and its place in the old order", () => {
    const hints = { areas: ["hq", "br"], nodes: { "area:hq": { order: 0, layer: 1 } } };
    expect(renameHints(hints, "area", "hq", "honsha", true)).toEqual({ areas: ["honsha", "br"], nodes: { "area:honsha": { order: 0, layer: 1 } } });
    expect(renameHints(hints, "area", "hq", "br", false)).toEqual({ areas: ["br"], nodes: {} });
  });
});
