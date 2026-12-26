import ELK from "elkjs/lib/elk.bundled.js";
import { describe, expect, it } from "vitest";
import type { Board, BoardItem } from "@/shared/board";
import type { Grid } from "@/shared/grid";
import { autoArrange } from "./arrange";
import { toCoords } from "./coords";

const elk = new ELK();
const item = (key: string, frame: string | null, extra: Partial<BoardItem> = {}): BoardItem => ({ key, kind: key.split(":")[0] as BoardItem["kind"], frame, ...extra });

// hq holds f1 (a frame) and core / sw2 / ap1; the top holds the cloud and hq.
const BOARD: Board = {
  frames: [
    { key: "area:hq", parent: null },
    { key: "area:f1", parent: "area:hq" },
  ],
  items: [
    item("area:hq", null),
    item("area:f1", "area:hq"),
    item("device:core", "area:hq"),
    item("device:sw2", "area:hq"),
    item("device:ap1", "area:hq"),
    item("device:f1a", "area:f1"),
    item("device:f1b", "area:f1"),
    item("cloud:inet", null),
  ],
  links: [
    { key: "link:0", source: "cloud:inet", target: "device:core" },
    { key: "link:1", source: "device:core", target: "device:sw2" },
    { key: "link:2", source: "device:sw2", target: "device:ap1" },
    { key: "link:3", source: "device:core", target: "device:f1a" },
  ],
  depth: { "cloud:inet": 0, "device:core": 1, "device:sw2": 2, "device:f1a": 2, "device:f1b": 0, "device:ap1": 3 },
};
const ALL = new Set(BOARD.items.map((i) => i.key));
const LINKS = new Set(BOARD.links.map((l) => l.key));

describe("toCoords", () => {
  const grid: Grid = {
    "cloud:inet": { row: 0, column: 0 },
    "area:hq": { row: 1, column: 0 },
    // core above sw2 and ap1 (column 1); f1 (wider) in column 0.
    "device:core": { row: 0, column: 1 },
    "area:f1": { row: 1, column: 0 },
    "device:sw2": { row: 1, column: 1 },
    "device:ap1": { row: 2, column: 1 },
    "device:f1a": { row: 0, column: 0 },
    "device:f1b": { row: 0, column: 1 },
  };
  const coords = (sizes = {}) => toCoords(elk, { board: BOARD, grid, drawn: ALL, links: LINKS, sizes, rem: 16 });

  it("lines up the centres of a column, whatever the widths, a frame included", async () => {
    // sw2 is wide, ap1 narrow.
    const c = await coords({ "device:sw2": { width: 220, height: 84 }, "device:ap1": { width: 40, height: 40 } });
    const mid = (k: string) => c[k]!.x + c[k]!.width / 2;
    expect(mid("device:sw2")).toBe(mid("device:core"));
    expect(mid("device:ap1")).toBe(mid("device:core"));
    // The widest of the column sets its left edge.
    expect(c["device:sw2"]!.x).toBeLessThan(c["device:core"]!.x);
    expect(c["area:f1"]!.x + c["area:f1"]!.width).toBeLessThan(c["device:sw2"]!.x);
  });

  it("widens only the column of a wide item", async () => {
    // In f1, f1a (column 0) is wide: f1b (column 1) follows it, a gap apart.
    const narrow = await coords();
    const wide = await coords({ "device:f1a": { width: 300, height: 84 } });
    const gap = (c: typeof wide) => c["device:f1b"]!.x - (c["device:f1a"]!.x + c["device:f1a"]!.width);
    expect(gap(wide)).toBe(64);
    expect(gap(narrow)).toBe(64);
    // In hq, core's column is not widened by it: its centre stays a gap right of f1.
    const right = (c: typeof wide) => c["area:f1"]!.x + c["area:f1"]!.width;
    expect(wide["device:core"]!.x + wide["device:core"]!.width / 2 - right(wide)).toBe(64 + 48);
  });

  it("stacks the rows, and puts what a frame holds inside it", async () => {
    const c = await coords();
    expect(c["device:core"]!.y).toBeLessThan(c["device:sw2"]!.y);
    expect(c["device:sw2"]!.y).toBeLessThan(c["device:ap1"]!.y);
    for (const k of ["device:core", "area:f1", "device:ap1"]) {
      const hq = c["area:hq"]!;
      const b = c[k]!;
      expect(b.x >= hq.x && b.y >= hq.y && b.x + b.width <= hq.x + hq.width && b.y + b.height <= hq.y + hq.height, k).toBe(true);
    }
    const f1 = c["area:f1"]!;
    expect(c["device:f1a"]!.x).toBeGreaterThan(f1.x);
    expect(c["device:f1a"]!.y).toBeGreaterThan(f1.y);
  });

  it("closes up rows without items, and keeps the room of columns without items", async () => {
    const gap: Grid = { ...grid, "device:ap1": { row: 7, column: 3 } };
    const c = await toCoords(elk, { board: BOARD, grid: gap, drawn: ALL, links: LINKS, sizes: {}, rem: 16 });
    const plain = await coords();
    expect(c["device:ap1"]!.y).toBe(plain["device:ap1"]!.y);
    expect(c["device:ap1"]!.x).toBeGreaterThan(plain["device:ap1"]!.x);
  });

  it("gives an empty frame room to be seen", async () => {
    const empty = new Set([...ALL].filter((k) => !k.startsWith("device:f1")));
    const c = await toCoords(elk, { board: BOARD, grid, drawn: empty, links: LINKS, sizes: {}, rem: 16 });
    expect(c["area:f1"]).toMatchObject({ width: 200, height: 140 });
  });
});

describe("autoArrange", () => {
  it("puts the end nearer the outside above, members of a frame relative to it", async () => {
    const c = await autoArrange(elk, BOARD, [null, "area:hq"], ALL, LINKS);
    expect(c["cloud:inet"]!.y).toBeLessThan(c["area:hq"]!.y);
    expect(c["device:core"]!.y).toBeLessThan(c["device:sw2"]!.y);
    expect(c["device:sw2"]!.y).toBeLessThan(c["device:ap1"]!.y);
    // f1 is linked through f1a: it goes below core too.
    expect(c["device:core"]!.y).toBeLessThan(c["area:f1"]!.y);
    // Only the frames asked for.
    expect(c["device:f1a"]).toBeUndefined();
  });
});

describe("toCoords, a bus (spec §4 bus)", () => {
  // A bus in column 1 joined to devices in columns 0 and 2; a wide device in column 0.
  const board: Board = {
    frames: [],
    items: [item("segment:s", null, { span: ["device:a", "device:c"] }), item("device:a", null), item("device:b", null), item("device:c", null)],
    links: [
      { key: "tap:0", type: "tap", source: "device:a", target: "segment:s" },
      { key: "tap:1", type: "tap", source: "device:c", target: "segment:s" },
    ],
    depth: {},
  };
  const grid: Grid = {
    "segment:s": { row: 1, column: 1 },
    "device:a": { row: 0, column: 0 },
    "device:b": { row: 0, column: 1 },
    "device:c": { row: 2, column: 2 },
  };
  const drawn = new Set(board.items.map((i) => i.key));
  const links = new Set(board.links.map((l) => l.key));
  // 1rem = 16px: a is 200 wide, others 96 (6rem); columns 4rem (64) apart; the bus's head 80.
  const sizes = { "device:a": { width: 200, height: 84 }, "segment:s": { width: 80, height: 32 } };

  it("covers its own cell and those of its devices, its head left of the line; it widens no column", async () => {
    const c = await toCoords(elk, { board, grid, drawn, links, sizes, rem: 16 });
    const left = (k: string) => c[k]!.x;
    const right = (k: string) => c[k]!.x + c[k]!.width;
    // Columns: 0 is 200 wide (a), 1 and 2 are 96 (b; c), not widened by the bus.
    expect(left("device:b") - right("device:a")).toBe(64);
    expect(c["device:b"]!.width).toBe(96);
    // The line runs from the left edge of column 0 to the right edge of column 2; the head before it.
    expect(left("segment:s") + 80).toBe(left("device:a"));
    expect(right("segment:s")).toBe(right("device:c"));
    expect(c["segment:s"]!.height).toBe(32);
  });

  it("covers its own cell even when its devices are all on one side", async () => {
    const c = await toCoords(elk, { board, grid: { ...grid, "segment:s": { row: 1, column: 3 } }, drawn, links, sizes, rem: 16 });
    expect(c["segment:s"]!.x + c["segment:s"]!.width).toBe(c["device:c"]!.x + 96 + 64 + 96);
  });
});
