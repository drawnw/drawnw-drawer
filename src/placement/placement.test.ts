import { describe, expect, it } from "vitest";
import type { Board, BoardItem } from "@/shared/board";
import type { Show } from "@/shared/view";
import { fromCoords, resolve, visible } from ".";

// hq (with hq-1f inside) and br at the top, a cloud; devices in them; a "?" next to rt.
const item = (key: string, frame: string | null, extra: Partial<BoardItem> = {}): BoardItem => {
  const [kind, id] = key.split(":") as [BoardItem["kind"], string];
  return { key, kind, id, frame, ...extra };
};
const BOARD: Board = {
  frames: [
    { key: "area:hq", parent: null },
    { key: "area:hq-1f", parent: "area:hq" },
    { key: "area:br", parent: null },
  ],
  items: [
    item("area:hq", null),
    item("area:hq-1f", "area:hq"),
    item("area:br", null),
    item("device:rt", "area:hq-1f", { role: "router" }),
    item("device:pc", "area:hq-1f", { role: "client" }),
    item("device:br-rt", "area:br", { role: "router" }),
    item("cloud:inet", null),
    { key: "unknown:rt/e0", kind: "unknown", frame: "area:hq-1f", anchor: "device:rt" },
  ],
  links: [
    { key: "link:0", type: "carrier", source: "device:rt", target: "cloud:inet" },
    { key: "link:1", type: "carrier", source: "device:br-rt", target: "cloud:inet" },
    { key: "link:2", type: "cable", source: "device:rt", target: "unknown:rt/e0" },
    { key: "link:3", type: "wireless", source: "device:rt", target: "device:pc" },
  ],
  depth: {},
};
const drawn = (show: Show) => [...visible(BOARD, show).items].sort();
const links = (show: Show) => [...visible(BOARD, show).links].sort();

// Kind bus: two buses, devices in areas that are not frames.
const BUS: Board = {
  frames: [],
  items: [
    item("segment:staff", null, { span: ["device:rt", "device:sw"] }),
    item("segment:guest", null, { span: ["device:sw"] }),
    item("device:rt", null, { role: "router", area: "area:hq-1f" }),
    item("device:sw", null, { role: "l2switch", area: "area:hq" }),
    item("device:br-rt", null, { role: "router", area: "area:br" }),
  ],
  links: [
    { key: "tap:0", type: "tap", source: "device:rt", target: "segment:staff" },
    { key: "tap:1", type: "tap", source: "device:sw", target: "segment:staff" },
    { key: "tap:2", type: "tap", source: "device:sw", target: "segment:guest" },
  ],
  depth: {},
  picking: "bus",
  areas: [
    { key: "area:hq", id: "hq", parent: null },
    { key: "area:hq-1f", id: "hq-1f", parent: "area:hq" },
    { key: "area:br", id: "br", parent: null },
  ],
};
const onBus = (show: Show) => {
  const v = visible(BUS, show);
  return { items: [...v.items].sort(), links: [...v.links].sort() };
};

describe("visible, kind bus (spec §4 bus)", () => {
  it("B-1: draws the buses in segments; none without it", () => {
    expect(onBus({})).toEqual({ items: [], links: [] });
    expect(onBus({ segments: ["guest"] })).toEqual({ items: ["device:sw", "segment:guest"], links: ["tap:2"] });
  });

  it("B-2, B-4: draws the devices joined to a bus drawn, with a line to each such bus", () => {
    expect(onBus({ segments: ["staff", "guest"] })).toEqual({ items: ["device:rt", "device:sw", "segment:guest", "segment:staff"], links: ["tap:0", "tap:1", "tap:2"] });
  });

  it("B-2: picks devices by include and exclude, by the area each names", () => {
    expect(onBus({ segments: ["staff"], include: { areas: ["hq-1f"] } }).items).toEqual(["device:rt", "segment:staff"]);
    expect(onBus({ segments: ["staff"], exclude: { areas: ["hq"] } }).items).toEqual(["segment:staff"]);
    expect(onBus({ segments: ["staff"], exclude: { roles: ["router"] } }).links).toEqual(["tap:1"]);
  });

  it("B-3: links are not what it draws: show.links changes nothing", () => {
    expect(onBus({ segments: ["staff"], links: ["cable"] }).links).toEqual(["tap:0", "tap:1"]);
  });
});

describe("visible (spec §2)", () => {
  it("S-1: without include, every area, device and cloud is a candidate", () => {
    expect(drawn({})).toEqual(["area:br", "area:hq", "area:hq-1f", "cloud:inet", "device:br-rt", "device:pc", "device:rt", "unknown:rt/e0"]);
  });

  it("S-1: with include, only what one of its conditions picks; an area picks its descendants and their devices", () => {
    expect(drawn({ include: { areas: ["hq"] } })).toEqual(["area:hq", "area:hq-1f", "device:pc", "device:rt", "unknown:rt/e0"]);
    expect(drawn({ include: { roles: ["router"], clouds: ["inet"] } })).toContain("cloud:inet");
  });

  it("S-2: exclude takes away what it picks; an area takes its contents with it", () => {
    expect(drawn({ exclude: { roles: ["client"] } })).not.toContain("device:pc");
    expect(drawn({ exclude: { areas: ["hq"] } })).toEqual(["area:br", "cloud:inet", "device:br-rt"]);
    expect(drawn({ include: { areas: ["hq"] }, exclude: { devices: ["rt"] } })).toEqual(["area:hq", "area:hq-1f", "device:pc"]);
  });

  it("S-3: the frames of what is drawn are drawn, with their ancestors", () => {
    expect(drawn({ include: { devices: ["rt"] } })).toEqual(["area:hq", "area:hq-1f", "device:rt", "unknown:rt/e0"]);
  });

  it("S-4: a link is drawn when its type is shown and its device / cloud ends are drawn; a ? with its link", () => {
    expect(links({})).toEqual(["link:0", "link:1", "link:2", "link:3"]);
    expect(links({ links: ["carrier"] })).toEqual(["link:0", "link:1"]);
    expect(drawn({ links: ["carrier"] })).not.toContain("unknown:rt/e0");
    expect(links({ include: { areas: ["hq"] } })).toEqual(["link:2", "link:3"]);
  });

  it("S-6: ids that name nothing pick nothing", () => {
    expect(drawn({ include: { areas: ["nowhere"] } })).toEqual([]);
    expect(drawn({ exclude: { devices: ["nowhere"] } })).toHaveLength(8);
  });

  it("draws a loose ? / × wherever it was put", () => {
    const board = { ...BOARD, items: [...BOARD.items, { key: "loose:none:1", kind: "none", frame: "area:br", loose: true } as BoardItem] };
    expect(visible(board, { include: { areas: ["hq"] } }).items).toContain("loose:none:1");
    expect(visible(board, { include: { areas: ["hq"] } }).items).toContain("area:br");
  });
});

const ALL = new Set(BOARD.items.map((i) => i.key));
const cells = (...list: [string, number, number][]) => list.map(([key, row, column]) => ({ key, cell: { row, column } }));

describe("resolve (spec §3)", () => {
  it("P-1: the first cell of an element is used", () => {
    const { grid } = resolve(BOARD, ALL, cells(["device:rt", 0, 1], ["device:rt", 5, 5], ["device:pc", 0, 0]));
    expect(grid["device:rt"]).toEqual({ row: 0, column: 1 });
  });

  it("P-2: cells of elements that do not exist or are not drawn are ignored", () => {
    const drawnOnly = new Set([...ALL].filter((k) => k !== "device:pc"));
    const { grid } = resolve(BOARD, drawnOnly, cells(["device:gone", 0, 0], ["device:pc", 0, 0], ["device:rt", 0, 1]));
    expect(grid["device:gone"]).toBeUndefined();
    expect(grid["device:pc"]).toBeUndefined();
    expect(grid["device:rt"]).toEqual({ row: 0, column: 1 });
  });

  it("P-3: a frame where nothing drawn has a cell is arranged automatically", () => {
    const { grid, auto } = resolve(BOARD, ALL, cells(["device:rt", 0, 0]));
    expect(auto).toEqual([null, "area:hq", "area:br"]);
    expect(grid["area:hq"]).toBeUndefined();
    expect(grid["device:rt"]).toEqual({ row: 0, column: 0 });
  });

  it("P-4: a cell pointed at twice goes to the first in element order; the other moves right to the nearest free column", () => {
    // pc and rt both at (0,0); the ? at (0,1) keeps its cell, so pc moves to (0,2).
    const { grid } = resolve(BOARD, ALL, cells(["device:pc", 0, 0], ["unknown:rt/e0", 0, 1], ["device:rt", 0, 0]));
    expect(grid["device:rt"]).toEqual({ row: 0, column: 0 });
    expect(grid["unknown:rt/e0"]).toEqual({ row: 0, column: 1 });
    expect(grid["device:pc"]).toEqual({ row: 0, column: 2 });
  });

  it("P-5: elements without a cell go on a new row below the lowest used, in element order", () => {
    const { grid } = resolve(BOARD, ALL, cells(["area:br", 2, 3]));
    expect(grid["area:hq"]).toEqual({ row: 3, column: 0 });
    expect(grid["cloud:inet"]).toEqual({ row: 3, column: 1 });
    expect(grid["area:br"]).toEqual({ row: 2, column: 3 });
  });

  it("P-6: a ? without a cell goes one row below its device, in its column if free, else the nearest free one on the right", () => {
    expect(resolve(BOARD, ALL, cells(["device:rt", 0, 2], ["device:pc", 0, 0])).grid["unknown:rt/e0"]).toEqual({ row: 1, column: 2 });
    expect(resolve(BOARD, ALL, cells(["device:rt", 0, 2], ["device:pc", 1, 2])).grid["unknown:rt/e0"]).toEqual({ row: 1, column: 3 });
    // Its device without a cell is placed first (P-5), then the ? below it.
    expect(resolve(BOARD, ALL, cells(["device:pc", 0, 0])).grid).toMatchObject({
      "device:rt": { row: 1, column: 0 },
      "unknown:rt/e0": { row: 2, column: 0 },
    });
  });
});

describe("fromCoords", () => {
  const box = (x: number, y: number, width = 96, height = 84) => ({ x, y, width, height });

  it("reads rows by the middles, top to bottom, and columns left to right on each row", () => {
    const grid = fromCoords(BOARD, ["area:hq-1f"], {
      "device:rt": box(200, 0),
      "device:pc": box(0, 10, 96, 60),
      "unknown:rt/e0": box(220, 150, 40, 40),
    });
    expect(grid).toEqual({
      "device:pc": { row: 0, column: 0 },
      "device:rt": { row: 0, column: 1 },
      "unknown:rt/e0": { row: 1, column: 0 },
    });
  });

  it("reads only the frames asked for, and what has coordinates", () => {
    const grid = fromCoords(BOARD, [null], { "cloud:inet": box(0, 0), "device:rt": box(0, 0), "area:br": box(300, 200, 400, 300) });
    expect(grid).toEqual({ "cloud:inet": { row: 0, column: 0 }, "area:br": { row: 1, column: 0 } });
  });
});
