import { applyEdits, parse as coreParse } from "@drawnw/core";
import { describe, expect, it } from "vitest";
import type { View } from "@/shared/view";
import { keyOfRef, refOfKey } from "./cells";
import { blankFile, viewOps } from "./ops";
import { isViewValue, newView, readView } from "./read";

const parse = (text: string) => coreParse(text).value;
/** A view read from its text (as opened). */
const opened = (text: string, id = "v1") => readView(parse(text), id, text);
/** The view's file with what the view says applied by drawnw-core (as written). */
function write(view: View, facts: unknown): string {
  const r = applyEdits((view.file ?? blankFile()).text, viewOps(view, facts));
  if (!r.ok) throw new Error(JSON.stringify(r.diagnostics));
  return r.src;
}

// The example of spec layout/reference.md.
const EXAMPLE = `drawnwLayout: "0.3.0"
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
    expect(isViewValue({ drawnw: "0.3.0", network: { id: "n" } })).toBe(false);
    expect(isViewValue("text")).toBe(false);
  });

  it("reads the items, the show and the cells by key", () => {
    const view = opened(EXAMPLE);
    expect(view.file?.text).toBe(EXAMPLE);
    expect(view).toMatchObject({ id: "v1", drawnwLayout: "0.3.0", source: "network.drawnw.yaml", kind: "diagram", title: "本社 物理構成図" });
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
  it("leaves the spec's example as it was when nothing changed", () => {
    const view = opened(EXAMPLE);
    expect(viewOps(view, FACTS)).toEqual([]);
    expect(write(view, FACTS)).toBe(EXAMPLE);
  });

  it("writes a new view as the spec's example, and reads it back the same", () => {
    const view = { ...opened(EXAMPLE), file: undefined };
    expect(write(view, FACTS)).toBe(EXAMPLE);
    expect(readView(parse(write(view, FACTS)), "v1")).toEqual(view);
  });

  it("leaves out an empty show, no layout, and cells it cannot name", () => {
    const view = { ...newView("v", "network.drawnw.yaml", "空の図"), cells: [{ key: "device@3", cell: { row: 0, column: 0 } }] };
    expect(write(view, {})).toBe('drawnwLayout: "0.3.0"\nsource: network.drawnw.yaml\nkind: diagram\ntitle: 空の図\n');
  });

  const COMMENTED = EXAMPLE.replace("layout:\n", "# 置き場所\nlayout:\n").replace("{ device: hq-rt01, row: 0, column: 0 }", "{ device: hq-rt01, row: 0, column: 0 }  # ルーター");

  it("changes a cell moved in place, keeping the comments", () => {
    const view = opened(COMMENTED);
    const cells = view.cells.map((c) => (c.key === "device:hq-core01" ? { ...c, cell: { row: 2, column: 1 } } : c));
    expect(write({ ...view, cells }, FACTS)).toBe(COMMENTED.replace("{ device: hq-core01, row: 1, column: 0 }", "{ device: hq-core01, row: 2, column: 1 }"));
  });

  it("renames a cell's element in its place, and adds new cells at the end", () => {
    const view = opened(COMMENTED);
    const cells = [...view.cells.map((c) => (c.key === "device:hq-rt01" ? { ...c, key: "device:tokyo-rt01" } : c)), { key: "cloud:inet", cell: { row: 0, column: 1 } }];
    expect(write({ ...view, cells }, FACTS)).toBe(
      COMMENTED.replace("{ device: hq-rt01, row: 0, column: 0 }", "{ device: tokyo-rt01, row: 0, column: 0 }") + "  - { cloud: inet, row: 0, column: 1 }\n",
    );
  });

  it("removes cells of elements gone, and changes only the lists of show that changed", () => {
    const view = opened(COMMENTED);
    const cells = view.cells.filter((c) => c.key !== "area:hq-3f");
    const show = { ...view.show, include: { areas: ["hq", "br01"] }, links: undefined };
    const out = write({ ...view, cells, show }, FACTS);
    expect(out).toBe(
      COMMENTED.replace("  - { area: hq-3f, row: 1, column: 0 }\n", "").replace("include: { areas: [ hq ] }", "include: { areas: [ hq, br01 ] }").replace("  links: [ cable, carrier ]\n", ""),
    );
  });

  it("keeps the version of the file", () => {
    const old = EXAMPLE.replace('"0.3.0"', '"0.3.7"');
    expect(write({ ...opened(old), title: "T" }, FACTS)).toBe(old.replace("title: 本社 物理構成図", "title: T"));
  });
});

// The bus example of spec layout/reference.md.
const BUS = `drawnwLayout: "0.3.0"
source: network.drawnw.yaml
kind: bus
title: 本社 BUS図
show:
  segments: [ hq-staff, hq-guest ]

layout:
  - { device: hq-rt01, row: 0, column: 0 }
  - { segment: hq-staff, row: 1, column: 0 }
  - { device: hq-core01, row: 2, column: 0 }
  - { segment: hq-guest, row: 3, column: 0 }
`;

describe("a bus view", () => {
  it("reads segments by key and writes the spec's example as it is", () => {
    const view = readView(parse(BUS), "b");
    expect(view.kind).toBe("bus");
    expect(view.cells.map((c) => c.key)).toEqual(["device:hq-rt01", "segment:hq-staff", "device:hq-core01", "segment:hq-guest"]);
    expect(write(view, {})).toBe(BUS);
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
