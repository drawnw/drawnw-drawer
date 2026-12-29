import { parse } from "@drawnw/core";
import ELK from "elkjs/lib/elk.bundled.js";
import { taps as coreTaps } from "@drawnw/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { UNASSIGNED } from "@/kinds/diagram/graph";
import { placeAt } from "@/placement";
import type { View } from "@/shared/view";
import { looseOf, useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";
import { newView } from "@/view/read";
import { planOf, sceneOf } from "../scene";
import { applyDrop, dropPart, planDrop } from "./drag";
import { deleteElement, deleteItem, drawLine, drawTap, newSegment, renameElement, renameIface, tapChoices } from "./edit";
import { addView, editView, freeTitle, redo, removeView, undo } from "./views";

const elk = new ELK();
// The lines of kind bus, from drawnw-core in this thread (the app asks its worker).
const taps = async (facts: unknown) => coreTaps(facts);
const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../../../drawnw-core"), "crates/drawnw-check/tests/fixtures");
const referenceText = readFileSync(join(FIXTURES, "valid/reference_example.yaml"), "utf8");
const reference = (() => {
  const p = parse(referenceText);
  if (!p.ok) throw new Error("reference_example does not parse");
  return p.value;
})();
const ref = { text: referenceText, value: reference };
const source = { name: "network.drawnw.yaml" };
const ws = () => useWorkspace.getState();
const session = () => useSession.getState();
const view = (id: string, over: Partial<View> = {}): View => ({ ...newView(id, source.name, id), ...over });
const cellOf = (v: View | undefined, key: string) => v?.cells.find((c) => c.key === key)?.cell;
const shown = () => ws().views.find((v) => v.id === "a")!;

beforeEach(() => {
  ws().reset(ref, source, [view("a"), view("b")]);
  session().clear();
  session().setActiveView("a");
});

describe("placeAt", () => {
  const board = {
    frames: [],
    items: ["x", "y", "z"].map((k) => ({ key: k, kind: "device" as const, frame: null })),
    links: [],
    depth: {},
  };
  const grid = { x: { row: 0, column: 0 }, y: { row: 0, column: 1 }, z: { row: 1, column: 0 } };
  const box = (x: number, y: number) => ({ x, y, width: 100, height: 80 });
  const coords = { x: box(0, 0), y: box(200, 0), z: box(0, 140) };

  it("takes a free column on a row", async () => {
    expect(placeAt(board, grid, coords, null, "n", box(0, 0), { x: 210, y: 180 }).cell).toEqual({ row: 1, column: 1 });
  });

  it("takes a column in use, the rest of the row moving right", async () => {
    const p = placeAt(board, grid, coords, null, "n", box(0, 0), { x: 190, y: 40 });
    expect(p.cell).toEqual({ row: 0, column: 1 });
    expect(p.moved).toEqual({ y: { row: 0, column: 2 } });
  });

  it("makes a new row between rows, the rows below moving down", async () => {
    const p = placeAt(board, grid, coords, null, "n", box(0, 0), { x: 0, y: 110 });
    expect(p.cell).toEqual({ row: 1, column: 0 });
    expect(p.moved).toEqual({ z: { row: 2, column: 0 } });
    expect(p.marker.height).toBe(4);
  });
});

describe("drag", () => {
  it("moves a device to another row, writing the cells of its frame; undo puts it back", async () => {
    const scene = await sceneOf(elk, taps, reference, shown());
    const box = scene.coords["device:hq-core01"]!;
    const rt = scene.coords["device:hq-rt01"]!;
    // In the right padding of the 1F frame, level with the router.
    const f1 = scene.coords["area:hq-1f"]!;
    const drop = planDrop(scene, reference, "device:hq-core01", box, { x: f1.x + f1.width - 10 - box.width / 2, y: rt.y + rt.height / 2 }, { x: 0, y: 0 }, 16)!;
    expect(drop.ops).toEqual([]);
    await applyDrop("a", drop);
    const a = shown();
    expect(cellOf(a, "device:hq-core01")!.row).toBe(cellOf(a, "device:hq-rt01")!.row);
    expect(cellOf(ws().views[1], "device:hq-core01")).toBeUndefined();
    await undo();
    expect(shown().cells).toEqual([]);
  });

  it("moves a device into another area: its area changes in the same step", async () => {
    const scene = await sceneOf(elk, taps, reference, shown());
    const box = scene.coords["device:hq-core01"]!;
    const br = scene.coords["area:br01"]!;
    const drop = planDrop(scene, reference, "device:hq-core01", box, { x: br.x + 8, y: br.y + br.height / 2 }, { x: 0, y: 0 }, 16)!;
    await applyDrop("a", drop);
    expect((ws().facts as { devices: { id: string; area?: string }[] }).devices.find((d) => d.id === "hq-core01")!.area).toBe("br01");
    expect((await planOf(elk, taps, ws().facts, shown())).board.items.find((i) => i.key === "device:hq-core01")!.frame).toBe("area:br01");
    await undo();
    expect(ws().facts).toEqual(reference);
  });

  it("moves a device alone on its row along it: a vertical marker, nothing else moved", async () => {
    const scene = await sceneOf(elk, taps, reference, shown());
    const box = scene.coords["device:hq-floor01"]!;
    const y = box.y + box.height / 2;
    const drop = planDrop(scene, reference, "device:hq-floor01", box, { x: box.x + 60, y }, { x: box.x + 60, y }, 16)!;
    expect(drop.marker.height).toBeGreaterThan(drop.marker.width);
    expect(drop.cells["device:hq-floor01"]!.row).toBe(scene.grid["device:hq-floor01"]!.row);
    for (const [k, c] of Object.entries(drop.cells)) if (k !== "device:hq-floor01") expect(c, k).toEqual(scene.grid[k]);
  });

  it("shows where it will go inside the frame: a new column at its right edge, a new row at its bottom", async () => {
    const inside = (b: { x: number; y: number; width: number; height: number }, f: typeof b) =>
      b.x >= f.x && b.y >= f.y && b.x + b.width <= f.x + f.width && b.y + b.height <= f.y + f.height;
    const scene = await sceneOf(elk, taps, reference, shown());
    const box = scene.coords["device:hq-floor01"]!;
    const f3 = scene.coords["area:hq-3f"]!;
    const drop = (x: number, y: number) => planDrop(scene, reference, "device:hq-floor01", box, { x: x - box.width / 2, y }, { x, y }, 16)!;

    const right = drop(f3.x + f3.width - 10, box.y + box.height / 2);
    expect(inside(right.marker, f3) && inside(right.ghost, f3)).toBe(true);
    // The bar left of the shadow, the shadow at the right edge.
    expect(right.marker.x).toBeLessThan(right.ghost.x);
    expect(f3.x + f3.width - (right.ghost.x + right.ghost.width)).toBeLessThan(10);

    const below = drop(f3.x + 40, f3.y + f3.height - 10);
    expect(inside(below.marker, f3) && inside(below.ghost, f3)).toBe(true);
    // The bar under the last row, the shadow just above it.
    const q = scene.coords["unknown:hq-floor01/port24"]!;
    expect(below.marker.y).toBeGreaterThan(q.y + q.height);
    expect(below.ghost.y + below.ghost.height).toBeLessThanOrEqual(below.marker.y);

    // Dropped there, it is last in the frame (right of / below everything).
    await applyDrop("a", right);
    const after = await sceneOf(elk, taps, ws().facts, shown());
    const x = after.coords["none:hq-floor01/port23"]!;
    expect(after.coords["device:hq-floor01"]!.x).toBeGreaterThan(x.x);
  });

  it("makes a new column or row in the padding at the right or bottom of its frame, and leaves it outside", async () => {
    const scene = await sceneOf(elk, taps, reference, shown());
    const box = scene.coords["device:hq-floor01"]!;
    const f3 = scene.coords["area:hq-3f"]!;
    const drop = (x: number, y: number) => planDrop(scene, reference, "device:hq-floor01", box, { x: x - box.width / 2, y }, { x, y }, 16)!;
    const in3f = Object.entries(scene.grid).filter(([k]) => scene.board.items.find((i) => i.key === k)?.frame === "area:hq-3f").map(([, c]) => c);

    const right = drop(f3.x + f3.width - 10, box.y + box.height / 2);
    expect(right.frame).toBe("area:hq-3f");
    expect(right.ops).toEqual([]);
    expect(right.cells["device:hq-floor01"]!.column).toBe(Math.max(...in3f.map((c) => c.column)) + 1);
    const below = drop(f3.x + 40, f3.y + f3.height - 10);
    expect(below.frame).toBe("area:hq-3f");
    expect(below.cells["device:hq-floor01"]!.row).toBe(Math.max(...in3f.map((c) => c.row)) + 1);

    // Just outside the 1F frame, in the head office: out to the head office.
    const core = scene.coords["device:hq-core01"]!;
    const f1 = scene.coords["area:hq-1f"]!;
    const out = (x: number, y: number) => planDrop(scene, reference, "device:hq-core01", core, { x: x - core.width / 2, y }, { x, y }, 16)!;
    for (const d of [out(f1.x + f1.width + 10, core.y + core.height / 2), out(f1.x + 40, f1.y + f1.height + 10)]) {
      expect(d.frame).toBe("area:hq");
      expect(d.ops.length).toBeGreaterThan(0);
    }
  });

  it("takes a device dropped outside every frame out of its area, into the frame of devices without one", async () => {
    const scene = await sceneOf(elk, taps, reference, shown());
    const box = scene.coords["device:hq-floor01"]!;
    const hq = scene.coords["area:hq"]!;
    const at = { x: hq.x + hq.width + 400, y: hq.y + 40 };
    const drop = planDrop(scene, reference, "device:hq-floor01", box, { x: at.x - box.width / 2, y: at.y }, at, 16)!;
    expect(drop.frame).toBe(UNASSIGNED);
    await applyDrop("a", drop);
    expect((ws().facts as { devices: { id: string; area?: string }[] }).devices.find((d) => d.id === "hq-floor01")!.area).toBeUndefined();
    const after = await planOf(elk, taps, ws().facts, shown());
    expect(after.board.items.find((i) => i.key === "device:hq-floor01")!.frame).toBe(UNASSIGNED);
    // The frame has no cell (it cannot be named in a file): the view has none for it.
    expect(shown().cells.some((c) => c.key === UNASSIGNED)).toBe(false);
  });

  it("goes into another frame only from inside it", async () => {
    const scene = await sceneOf(elk, taps, reference, shown());
    const box = scene.coords["device:hq-floor01"]!;
    const br = scene.coords["area:br01"]!;
    const at = (x: number, y: number) => planDrop(scene, reference, "device:hq-floor01", box, { x: x - box.width / 2, y }, { x, y }, 16)!.frame;
    expect(at(br.x + br.width / 2, br.y + br.height / 2)).toBe("area:br01");
    // Just outside the branch, not its own frame: not into the branch.
    expect(at(br.x + br.width + 16, br.y + br.height / 2)).not.toBe("area:br01");
  });

  it("drops a new device and a loose ×", async () => {
    const scene = await sceneOf(elk, taps, reference, shown());
    const br = scene.coords["area:br01"]!;
    const key = await dropPart("a", scene, { kind: "device", role: "l2switch" }, { x: br.x + br.width / 2, y: br.y + br.height / 2 }, 16);
    expect(cellOf(shown(), key)).toBeDefined();
    expect(useWorkspace.temporal.getState().pastStates).toHaveLength(1);
    const x = await dropPart("a", scene, { kind: "none" }, { x: br.x + br.width / 2, y: br.y + br.height / 2 }, 16);
    expect(looseOf(session(), "a")).toMatchObject({ keys: [x], areas: { [x]: "br01" } });
    expect(looseOf(session(), "a").cells[x]).toBeDefined();
  });
});

describe("edit", () => {
  it("keeps every view as it is when a line is drawn", async () => {
    const before = await Promise.all(ws().views.map((v) => planOf(elk, taps, reference, v)));
    const { graph } = before[0]!;
    expect(await drawLine(elk, "a", graph, "device:hq-rt01", "device:br-rt01", "cable")).toBe(true);
    for (const [i, v] of ws().views.entries()) {
      const after = await planOf(elk, taps, ws().facts, v);
      expect(after.auto).toEqual([]);
      for (const k of before[i]!.items) expect(after.grid[k], k).toEqual(before[i]!.grid[k]);
    }
    await undo();
    expect(ws().facts).toEqual(reference);
    expect(shown().cells).toEqual([]);
  });

  it("deletes an element, keeping the rest in place", async () => {
    const { graph } = await planOf(elk, taps, reference, shown());
    await deleteElement(elk, "a", graph, "cloud:internet");
    expect((ws().facts as { clouds?: unknown[] }).clouds ?? []).toHaveLength(0);
    expect(shown().cells.length).toBeGreaterThan(0);
  });

  it("renames an id in the facts and in the cells of every view", async () => {
    ws().reset(ref, source, [view("a", { cells: [{ key: "device:hq-rt01", cell: { row: 0, column: 0 } }] }), view("b", { cells: [{ key: "device:hq-rt01", cell: { row: 1, column: 0 } }] })]);
    const index = (reference as { devices: { id: string }[] }).devices.findIndex((d) => d.id === "hq-rt01");
    await renameElement("devices", index, "hq-rt99");
    expect(ws().views.map((v) => v.cells[0]!.key)).toEqual(["device:hq-rt99", "device:hq-rt99"]);
  });

  it("renames the cell of a ? at a renamed interface", async () => {
    const text = 'drawnw: "0.3.0"\nnetwork: { id: n }\ndevices:\n  - id: d\n    interfaces:\n      - id: e0\nlinks:\n  - type: cable\n    endpoints:\n      - { device: d, interface: e0 }\n      - { unknown: true }\n';
    ws().reset({ text, value: parse(text).value }, source, [view("a", { cells: [{ key: "unknown:d/e0", cell: { row: 0, column: 0 } }] })]);
    await renameIface(0, 0, "zz");
    expect(shown().cells[0]!.key).toBe("unknown:d/zz");
    expect(shown().file!.text).toContain("{ unknown: { device: d, interface: zz }, row: 0, column: 0 }");
  });
});

// BUS図の題材 (e2e/fixtures/bus.yaml): the L2 switch is in both segments with no address.
const busText = readFileSync(join(import.meta.dirname, "../../../e2e/fixtures/bus.yaml"), "utf8");
const busFacts = (() => {
  const p = parse(busText);
  if (!p.ok) throw new Error("bus.yaml does not parse");
  return p.value;
})();
const bus = { text: busText, value: busFacts };
const busSource = { name: "bus.drawnw.yaml" };
const busView = (id = "a") => view(id, { kind: "bus", show: { segments: ["hq-staff", "hq-guest"] } });

describe("dragging in a bus view", () => {
  beforeEach(() => ws().reset(bus, busSource, [busView()]));

  it("moves a device to another column without changing its area", async () => {
    const scene = await sceneOf(elk, taps, busFacts, shown());
    const box = scene.coords["device:hq-sv01"]!;
    const core = scene.coords["device:hq-core01"]!;
    const y = core.y + core.height / 2;
    // Onto the core switch's cell: it takes it, the core switch moves right.
    const x = core.x + core.width / 2;
    const drop = planDrop(scene, busFacts, "device:hq-sv01", box, { x: x - box.width / 2, y }, { x, y }, 16)!;
    expect(drop.ops).toEqual([]);
    expect(drop.cells["device:hq-sv01"]).toEqual(scene.grid["device:hq-core01"]);
    await applyDrop("a", drop);
    expect(ws().facts).toEqual(busFacts);
    const after = await sceneOf(elk, taps, ws().facts, shown());
    expect(after.coords["device:hq-sv01"]!.x).toBeLessThan(after.coords["device:hq-core01"]!.x);
  });

  it("moves a bus to the row and the column under the pointer, its width aside", async () => {
    const scene = await sceneOf(elk, taps, busFacts, shown());
    const bus = scene.coords["segment:hq-guest"]!;
    const rt = scene.coords["device:hq-rt01"]!;
    // Grabbed anywhere along it and dropped above the router: a new row at the top, in the router's column.
    const pointer = { x: rt.x + rt.width / 2, y: rt.y - 30 };
    const drop = planDrop(scene, busFacts, "segment:hq-guest", bus, { x: pointer.x - 300, y: pointer.y }, pointer, 16)!;
    expect(drop.cells["segment:hq-guest"]).toEqual({ row: 0, column: scene.grid["device:hq-rt01"]!.column });
    expect(drop.cells["device:hq-rt01"]!.row).toBe(scene.grid["device:hq-rt01"]!.row + 1);
  });
});

describe("lines to buses", () => {
  type Iface = { id: string; ipv4?: string; segments?: string[] };
  const ifaceOf = (device: string, id: string) =>
    ((ws().facts as { devices: { id: string; interfaces?: Iface[] }[] }).devices.find((d) => d.id === device)!.interfaces ?? []).find((f) => f.id === id);

  it("offers the device's interfaces not drawn to the bus yet, with their addresses, a new one and the networks", async () => {
    ws().reset(bus, busSource, [busView()]);
    const { graph } = await planOf(elk, taps, busFacts, shown());
    expect(await tapChoices(graph, "segment:hq-guest", "device:hq-rt01")).toEqual({
      device: "device:hq-rt01",
      segment: "segment:hq-guest",
      interfaces: [{ id: "wan1", ipv4: "203.0.113.10/30" }, { id: "lan1", ipv4: "10.0.10.1/24" }],
      fresh: "if-1",
      networks: { ipv4: "10.0.20.0/24" },
    });
    // In the segment without an address: offered. Drawn already (vlan10): not.
    expect((await tapChoices(graph, "device:hq-core01", "segment:hq-staff"))!.interfaces.map((f) => f.id)).toEqual(["port1", "port47", "vlan20"]);
    expect(await tapChoices(graph, "device:hq-rt01", "device:hq-core01")).toBeUndefined();
  });

  it("puts an interface in a segment with its address, drawing the line; deleting it keeps the address; nothing moves", async () => {
    ws().reset(bus, busSource, [busView(), view("b")]);
    const before = await planOf(elk, taps, busFacts, shown());
    expect(await drawTap(elk, before.graph, "device:hq-rt01", "lan2", "segment:hq-guest", "10.0.20.254")).toBe(true);
    expect(ifaceOf("hq-rt01", "lan2")).toEqual({ id: "lan2", ipv4: "10.0.20.254", segments: ["hq-guest"] });
    // The frames arranged automatically got their cells first: nothing already drawn moved.
    const after = await planOf(elk, taps, ws().facts, shown());
    for (const k of before.items) expect(after.grid[k], k).toEqual(before.grid[k]);
    const tap = after.graph.edges.find((e) => e.source === "device:hq-rt01" && e.target === "segment:hq-guest")!;
    expect(tap.addresses).toEqual([".254"]);
    await deleteElement(elk, "a", after.graph, tap.key);
    expect(ifaceOf("hq-rt01", "lan2")).toEqual({ id: "lan2", ipv4: "10.0.20.254" });
  });

  it("sets the address of an interface in the segment already, and draws it", async () => {
    ws().reset(bus, busSource, [busView()]);
    const { graph } = await planOf(elk, taps, busFacts, shown());
    expect(await drawTap(elk, graph, "device:hq-floor01", "port1", "segment:hq-staff", "10.0.10.3")).toBe(true);
    expect(ifaceOf("hq-floor01", "port1")).toEqual({ id: "port1", segments: ["hq-staff", "hq-guest"], ipv4: "10.0.10.3" });
    expect((await planOf(elk, taps, ws().facts, shown())).items).toContain("device:hq-floor01");
  });

  it("puts it in the segment but draws no line for an address outside its network, or none", async () => {
    ws().reset(bus, busSource, [busView()]);
    const { graph } = await planOf(elk, taps, busFacts, shown());
    expect(await drawTap(elk, graph, "device:hq-rt01", "wan1", "segment:hq-guest")).toBe(false);
    expect(ifaceOf("hq-rt01", "wan1")).toEqual({ id: "wan1", ipv4: "203.0.113.10/30", segments: ["hq-guest"] });
    expect(await drawTap(elk, graph, "device:hq-rt01", "lan9", "segment:hq-guest", "192.0.2.1")).toBe(false);
    expect(ifaceOf("hq-rt01", "lan9")).toEqual({ id: "lan9", ipv4: "192.0.2.1", segments: ["hq-guest"] });
  });

  it("writes an address with a : as IPv6", async () => {
    ws().reset(bus, busSource, [busView()]);
    const { graph } = await planOf(elk, taps, busFacts, shown());
    await drawTap(elk, graph, "device:hq-rt01", "lan1", "segment:hq-guest", "2001:db8::1");
    expect(ifaceOf("hq-rt01", "lan1")).toMatchObject({ ipv4: "10.0.10.1/24", ipv6: "2001:db8::1" });
  });

  it("adds a new segment to what every bus view draws, not to a diagram's regions", async () => {
    ws().reset(ref, source, [busView(), view("b", { show: { segments: ["hq-staff"] } })]);
    const id = await newSegment(["hq"]);
    expect(ws().views.map((v) => v.show.segments)).toEqual([["hq-staff", "hq-guest", id], ["hq-staff"]]);
    await undo();
    expect(ws().views.map((v) => v.show.segments)).toEqual([["hq-staff", "hq-guest"], ["hq-staff"]]);
  });

  it("makes a new bus view drawing every segment there is", async () => {
    const id = addView("BUS", "bus");
    expect(ws().views.find((v) => v.id === id)).toMatchObject({ kind: "bus", show: { segments: ["hq-staff", "hq-guest"] }, cells: [] });
  });
});

describe("show follows the facts", () => {
  const indexOf = (collection: string, id: string) => ((reference as Record<string, { id: string }[]>)[collection] ?? []).findIndex((x) => x.id === id);
  const show = (id: string) => ws().views.find((v) => v.id === id)!.show;

  it("renames ids in include, exclude and segments of every view", async () => {
    ws().reset(ref, source, [
      view("a", { show: { include: { devices: ["hq-rt01", "hq-core01"], areas: ["hq"] }, segments: ["hq-staff"] } }),
      view("b", { show: { exclude: { devices: ["hq-rt01"], clouds: ["internet"] } } }),
    ]);
    await renameElement("devices", indexOf("devices", "hq-rt01"), "hq-rt99");
    await renameElement("areas", indexOf("areas", "hq"), "head");
    await renameElement("clouds", indexOf("clouds", "internet"), "inet");
    await renameElement("segments", indexOf("segments", "hq-staff"), "staff");
    expect(show("a")).toEqual({ include: { devices: ["hq-rt99", "hq-core01"], areas: ["head"] }, segments: ["staff"] });
    expect(show("b")).toEqual({ exclude: { devices: ["hq-rt99"], clouds: ["inet"] } });
    for (let i = 0; i < 4; i++) await undo();
    expect(show("a")).toEqual({ include: { devices: ["hq-rt01", "hq-core01"], areas: ["hq"] }, segments: ["hq-staff"] });
  });

  it("keeps a renamed list free of duplicates", async () => {
    ws().reset(ref, source, [view("a", { show: { segments: ["hq-staff", "hq-guest"] } })]);
    await renameElement("segments", indexOf("segments", "hq-staff"), "hq-guest");
    expect(show("a").segments).toEqual(["hq-guest"]);
  });

  it("drops the id of an element deleted on the canvas", async () => {
    ws().reset(ref, source, [view("a", { show: { include: { clouds: ["internet"], devices: ["hq-rt01"] } } })]);
    const { graph } = await planOf(elk, taps, reference, shown());
    await deleteElement(elk, "a", graph, "cloud:internet");
    expect(show("a")).toEqual({ include: { clouds: [], devices: ["hq-rt01"] } });
    await undo();
    expect(show("a").include?.clouds).toEqual(["internet"]);
  });

  it("drops the id of a segment deleted from the panel", async () => {
    ws().reset(ref, source, [view("a", { show: { segments: ["hq-staff", "hq-guest"] } }), view("b")]);
    await deleteItem("segments", indexOf("segments", "hq-staff"));
    expect(show("a").segments).toEqual(["hq-guest"]);
    expect(ws().views.find((v) => v.id === "b")!.show).toEqual({});
  });
});

describe("views", () => {
  it("adds views with distinct titles, and shows the new one", async () => {
    const id = addView("a");
    expect(ws().views.find((v) => v.id === id)!.title).toBe("a 2");
    expect(session().activeView).toBe(id);
    expect(freeTitle(ws().views, "c")).toBe("c");
  });

  it("removes a view and shows the next", async () => {
    removeView("a");
    expect(ws().views.map((v) => v.id)).toEqual(["b"]);
    expect(session().activeView).toBe("b");
  });

  it("shows the view an undone step changed, unless it is shown", async () => {
    editView("b", { show: { segments: [] } });
    await undo();
    expect(session().activeView).toBe("b");
    await redo();
    expect(session().activeView).toBe("b");
    editView("a", { title: "x" });
    editView("b", { title: "x" });
    expect(ws().views.map((v) => v.title)).toEqual(["x", "x 2"]);
    session().setActiveView("b");
    await undo();
    expect(session().activeView).toBe("b");
  });
});
