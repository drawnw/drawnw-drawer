import { describe, expect, it } from "vitest";
import { renameHints } from "./hints";

describe("renameHints", () => {
  const hints = { sites: ["b", "a"], nodes: { "device:r": { order: 1, layer: 1 }, "cloud:c": { order: 0 } } };

  it("moves a device's or cloud's hint to its new id", () => {
    expect(renameHints(hints, "device", "r", "r2", true).nodes).toEqual({ "device:r2": { order: 1, layer: 1 }, "cloud:c": { order: 0 } });
    expect(renameHints(hints, "cloud", "c", "inet", true).nodes).toEqual({ "device:r": { order: 1, layer: 1 }, "cloud:inet": { order: 0 } });
  });

  it("keeps a site's place in the site order", () => {
    expect(renameHints(hints, "site", "b", "b2", true).sites).toEqual(["b2", "a"]);
  });

  it("drops the hint when the new id is shared, and leaves elements without hints alone", () => {
    expect(renameHints(hints, "device", "r", "s", false).nodes).toEqual({ "cloud:c": { order: 0 } });
    expect(renameHints(hints, "site", "b", "a", false).sites).toEqual(["a"]);
    expect(renameHints(hints, "device", "x", "y", true)).toBe(hints);
  });
});
