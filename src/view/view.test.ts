import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { keyOfRef, refOfKey } from "./cells";
import { isViewValue, newView, readView } from "./read";
import { writeView } from "./write";

// The example of spec layout/reference.md.
const EXAMPLE = `drawnwLayout: "0.2.0"
source: network.drawnw.yaml
kind: diagram
title: 本社 物理構成図
show:
  include: { areas: [ hq ] }
  exclude: { roles: [ client ] }
  segments: [ hq-staff ]
  links: [ cable, carrier ]

layout:
  - { area: hq, row: 0, column: 0 }
  - { area: hq-1f, row: 0, column: 0 }
  - { area: hq-3f, row: 1, column: 0 }
  - { device: hq-rt01, row: 0, column: 0 }
  - { device: hq-core01, row: 1, column: 0 }
  - { device: hq-floor01, row: 0, column: 0 }
  - { unknown: { device: hq-floor01, interface: port24 }, row: 1, column: 0 }
  - { none: { device: hq-floor01, interface: port23 }, row: 1, column: 1 }
`;

// The facts the example's "?" and "×" stand in.
const FACTS = {
  links: [
    { type: "cable", endpoints: [{ device: "hq-floor01", interface: "port24" }, { unknown: true }] },
    { type: "cable", endpoints: [{ none: true }, { device: "hq-floor01", interface: "port23" }] },
  ],
};

describe("reading a view", () => {
  it("tells a view file by drawnwLayout at the top", () => {
    expect(isViewValue(parse(EXAMPLE))).toBe(true);
    expect(isViewValue({ drawnw: "0.2.1", network: { id: "n" } })).toBe(false);
    expect(isViewValue("text")).toBe(false);
  });

  it("reads the items, the show and the cells by key", () => {
    const view = readView(parse(EXAMPLE), "v1");
    expect(view).toMatchObject({ id: "v1", drawnwLayout: "0.2.0", source: "network.drawnw.yaml", kind: "diagram", title: "本社 物理構成図" });
    expect(view.show).toEqual({ include: { areas: ["hq"] }, exclude: { roles: ["client"] }, segments: ["hq-staff"], links: ["cable", "carrier"] });
    expect(view.cells.map((c) => [c.key, c.cell.row, c.cell.column])).toEqual([
      ["area:hq", 0, 0],
      ["area:hq-1f", 0, 0],
      ["area:hq-3f", 1, 0],
      ["device:hq-rt01", 0, 0],
      ["device:hq-core01", 1, 0],
      ["device:hq-floor01", 0, 0],
      ["unknown:hq-floor01/port24", 1, 0],
      ["none:hq-floor01/port23", 1, 1],
    ]);
  });

  it("leaves out what it cannot use, and keeps cells written twice (spec P-1 picks the first)", () => {
    const view = readView(
      {
        drawnwLayout: "0.1.0",
        show: { include: { areas: ["hq", 3, "hq"], bogus: [1] }, links: ["cable", "fiber"], segments: "x" },
        layout: [
          { device: "a", row: 0, column: 0 },
          { device: "a", row: 1, column: 0 },
          { device: "b", row: -1, column: 0 },
          { device: "c", row: 0 },
          { row: 0, column: 0 },
          { unknown: { device: "d" }, row: 0, column: 0 },
          "e",
        ],
      },
      "v",
    );
    expect(view.show).toEqual({ include: { areas: ["hq"] }, links: ["cable"], segments: [] });
    expect(view.cells).toEqual([
      { key: "device:a", cell: { row: 0, column: 0 } },
      { key: "device:a", cell: { row: 1, column: 0 } },
    ]);
    expect(readView(null, "v")).toEqual(newView("v", "", ""));
  });
});

describe("writing a view", () => {
  it("writes the spec's example back as it was", () => {
    const view = readView(parse(EXAMPLE), "v1");
    expect(writeView(view, FACTS)).toBe(EXAMPLE);
  });

  it("round-trips", () => {
    const view = readView(parse(EXAMPLE), "v1");
    expect(readView(parse(writeView(view, FACTS)), "v1")).toEqual(view);
  });

  it("leaves out an empty show, no layout, and cells it cannot name", () => {
    const view = { ...newView("v", "network.drawnw.yaml", "空の図"), cells: [{ key: "device@3", cell: { row: 0, column: 0 } }] };
    expect(writeView(view, {})).toBe('drawnwLayout: "0.2.0"\nsource: network.drawnw.yaml\nkind: diagram\ntitle: 空の図\n');
  });
});

// The bus example of spec layout/reference.md.
const BUS = `drawnwLayout: "0.2.0"
source: network.drawnw.yaml
kind: bus
title: 本社 BUS図
show:
  segments: [ hq-staff, hq-guest ]

layout:
  - { device: hq-rt01, row: 0, column: 0 }
  - { segment: hq-staff, row: 1, column: 0 }
  - { device: hq-core01, row: 2, column: 0 }
  - { device: hq-floor01, row: 2, column: 1 }
  - { segment: hq-guest, row: 3, column: 0 }
`;

describe("a bus view", () => {
  it("reads segments by key and writes the spec's example back as it was", () => {
    const view = readView(parse(BUS), "b");
    expect(view.kind).toBe("bus");
    expect(view.cells.map((c) => c.key)).toEqual(["device:hq-rt01", "segment:hq-staff", "device:hq-core01", "device:hq-floor01", "segment:hq-guest"]);
    expect(writeView(view, {})).toBe(BUS);
  });

  it("writes the version the drawer writes, whatever the file had", () => {
    const view = readView(parse(BUS.replace('"0.2.0"', '"0.1.0"')), "b");
    expect(writeView(view, {})).toBe(BUS);
  });

  it("makes a new view of a kind, with what it shows", () => {
    expect(newView("v", "n.yaml", "B", "bus", { segments: ["s"] })).toMatchObject({ kind: "bus", show: { segments: ["s"] }, cells: [] });
  });
});

describe("cells and keys", () => {
  it("names areas, devices, clouds and segments by id", () => {
    for (const [ref, key] of [
      [{ area: "hq" }, "area:hq"],
      [{ device: "r:1" }, "device:r:1"],
      [{ cloud: "inet" }, "cloud:inet"],
      [{ segment: "hq-staff" }, "segment:hq-staff"],
    ] as const) {
      expect(keyOfRef(ref)).toBe(key);
      expect(refOfKey(key, {})).toEqual(ref);
    }
  });

  it("names a ? or × by the other end of its link, even when the device id has a /", () => {
    const facts = { links: [{ endpoints: [{ device: "rack/1", interface: "ge0/1" }, { unknown: true }] }] };
    expect(keyOfRef({ unknown: { device: "rack/1", interface: "ge0/1" } })).toBe("unknown:rack/1/ge0/1");
    expect(refOfKey("unknown:rack/1/ge0/1", facts)).toEqual({ unknown: { device: "rack/1", interface: "ge0/1" } });
  });

  it("cannot name what has no id, or a ? no link has", () => {
    expect(refOfKey("device@2", {})).toBeUndefined();
    expect(refOfKey("unknown@0/1", {})).toBeUndefined();
    expect(refOfKey("unknown:r/e0", {})).toBeUndefined();
    expect(keyOfRef({ link: 1 })).toBeUndefined();
  });
});
