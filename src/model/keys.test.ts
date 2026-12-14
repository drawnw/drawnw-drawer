import { describe, expect, it } from "vitest";
import { itemKeys, readEndpoint, resolveKey, unknownKeys } from "./keys";

describe("itemKeys", () => {
  it("uses the id when unique, the index otherwise", () => {
    const doc = { devices: [{ id: "a" }, { id: "b" }, { id: "a" }, {}, "x", { id: "" }, { id: 3 }] };
    expect(itemKeys(doc, "device")).toEqual([
      "device@0",
      "device:b",
      "device@2",
      "device@3",
      "device@4",
      "device@5",
      "device@6",
    ]);
  });

  it("copes with a missing or malformed collection", () => {
    expect(itemKeys({}, "site")).toEqual([]);
    expect(itemKeys({ sites: "x" }, "site")).toEqual([]);
    expect(itemKeys(null, "cloud")).toEqual([]);
  });
});

describe("readEndpoint", () => {
  it("reads the three forms", () => {
    expect(readEndpoint({ device: "d", interface: "e0" })).toEqual({ kind: "device", device: "d", interface: "e0" });
    expect(readEndpoint({ cloud: "c" })).toEqual({ kind: "cloud", cloud: "c" });
    expect(readEndpoint({ unknown: true })).toEqual({ kind: "unknown" });
  });

  it("reports anything else as invalid", () => {
    for (const ep of [{ unknown: false }, { device: "d" }, {}, null, "d", { cloud: "" }]) {
      expect(readEndpoint(ep)).toEqual({ kind: "invalid" });
    }
  });
});

describe("unknownKeys", () => {
  it("names a ? after the interface on the other end, or by position", () => {
    const u = { unknown: true };
    const doc = {
      links: [
        { endpoints: [{ device: "r", interface: "e0" }, u] },
        { endpoints: [u, u] },
        { endpoints: [{ cloud: "c" }, u] },
        { endpoints: [{ device: "s", interface: "e1" }, u] },
        { endpoints: [u, { device: "s", interface: "e1" }] },
        { endpoints: "broken" },
      ],
    };
    expect(Object.fromEntries(unknownKeys(doc))).toEqual({
      "0/1": "unknown:r/e0",
      "1/0": "unknown@1/0",
      "1/1": "unknown@1/1",
      "2/1": "unknown@2/1",
      "3/1": "unknown@3/1",
      "4/0": "unknown@4/0",
    });
  });
});

describe("resolveKey", () => {
  const doc = { sites: [{ id: "s" }], devices: [{ id: "a" }, { id: "a" }, { id: "b" }], links: [{}] };
  it("finds items by key", () => {
    expect(resolveKey(doc, "site:s")).toEqual({ collection: "sites", index: 0 });
    expect(resolveKey(doc, "device@1")).toEqual({ collection: "devices", index: 1 });
    expect(resolveKey(doc, "device:b")).toEqual({ collection: "devices", index: 2 });
    expect(resolveKey(doc, "link:0")).toEqual({ collection: "links", index: 0 });
  });
  it("returns null for keys that point nowhere", () => {
    for (const k of ["device:a", "device:z", "link:1", "unknown:a/e0", "site:?", "cloud@0"]) expect(resolveKey(doc, k)).toBeNull();
  });
});
