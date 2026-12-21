import { parse } from "@drawnw/core";
import ELK from "elkjs/lib/elk.bundled.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { placeAt } from "@/placement";
import type { View } from "@/shared/view";
import { looseOf, useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";
import { newView } from "@/view/read";
import { planOf, sceneOf } from "../scene";
import { applyDrop, dropPart, planDrop } from "./drag";
import { deleteElement, drawLine, renameElement, renameIface } from "./edit";
import { addView, editView, freeTitle, redo, removeView, undo } from "./views";

const elk = new ELK();
const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../../../drawnw-core"), "crates/drawnw-check/tests/fixtures");
const reference = (() => {
  const p = parse(readFileSync(join(FIXTURES, "valid/reference_example.yaml"), "utf8"));
  if (!p.ok) throw new Error("reference_example does not parse");
  return p.value;
})();
const source = { name: "network.drawnw.yaml", text: "", value: reference, hasComments: false };
const ws = () => useWorkspace.getState();
const session = () => useSession.getState();
const view = (id: string, over: Partial<View> = {}): View => ({ ...newView(id, source.name, id), ...over });
const cellOf = (v: View | undefined, key: string) => v?.cells.find((c) => c.key === key)?.cell;
const shown = () => ws().views.find((v) => v.id === "a")!;

beforeEach(() => {
  ws().reset(reference, source, [view("a"), view("b")]);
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

  it("takes a free column on a row", () => {
    expect(placeAt(board, grid, coords, null, "n", box(0, 0), { x: 210, y: 180 }).cell).toEqual({ row: 1, column: 1 });
  });

  it("takes a column in use, the rest of the row moving right", () => {
    const p = placeAt(board, grid, coords, null, "n", box(0, 0), { x: 190, y: 40 });
    expect(p.cell).toEqual({ row: 0, column: 1 });
    expect(p.moved).toEqual({ y: { row: 0, column: 2 } });
  });

  it("makes a new row between rows, the rows below moving down", () => {
    const p = placeAt(board, grid, coords, null, "n", box(0, 0), { x: 0, y: 110 });
    expect(p.cell).toEqual({ row: 1, column: 0 });
    expect(p.moved).toEqual({ z: { row: 2, column: 0 } });
    expect(p.marker.height).toBe(4);
  });
});

describe("drag", () => {
  it("moves a device to another row, writing the cells of its frame; undo puts it back", async () => {
    const scene = await sceneOf(elk, reference, shown());
    const box = scene.coords["device:hq-core01"]!;
    const rt = scene.coords["device:hq-rt01"]!;
    const drop = planDrop(scene, reference, "device:hq-core01", box, { x: rt.x + rt.width + 200, y: rt.y + rt.height / 2 }, { x: 0, y: 0 }, 16)!;
    expect(drop.ops).toEqual([]);
    applyDrop("a", drop);
    const a = shown();
    expect(cellOf(a, "device:hq-core01")!.row).toBe(cellOf(a, "device:hq-rt01")!.row);
    expect(cellOf(ws().views[1], "device:hq-core01")).toBeUndefined();
    undo();
    expect(shown().cells).toEqual([]);
  });

  it("moves a device into another area: its area changes in the same step", async () => {
    const scene = await sceneOf(elk, reference, shown());
    const box = scene.coords["device:hq-core01"]!;
    const br = scene.coords["area:br01"]!;
    const drop = planDrop(scene, reference, "device:hq-core01", box, { x: br.x + 8, y: br.y + br.height / 2 }, { x: 0, y: 0 }, 16)!;
    applyDrop("a", drop);
    expect((ws().facts as { devices: { id: string; area?: string }[] }).devices.find((d) => d.id === "hq-core01")!.area).toBe("br01");
    expect((await planOf(elk, ws().facts, shown())).board.items.find((i) => i.key === "device:hq-core01")!.frame).toBe("area:br01");
    undo();
    expect(ws().facts).toEqual(reference);
  });

  it("drops a new device and a loose ×", async () => {
    const scene = await sceneOf(elk, reference, shown());
    const br = scene.coords["area:br01"]!;
    const key = dropPart("a", scene, { kind: "device", role: "l2switch" }, { x: br.x + br.width / 2, y: br.y + br.height / 2 }, 16);
    expect(cellOf(shown(), key)).toBeDefined();
    expect(useWorkspace.temporal.getState().pastStates).toHaveLength(1);
    const x = dropPart("a", scene, { kind: "none" }, { x: br.x + br.width / 2, y: br.y + br.height / 2 }, 16);
    expect(looseOf(session(), "a")).toMatchObject({ keys: [x], areas: { [x]: "br01" } });
    expect(looseOf(session(), "a").cells[x]).toBeDefined();
  });
});

describe("edit", () => {
  it("keeps every view as it is when a line is drawn", async () => {
    const before = await Promise.all(ws().views.map((v) => planOf(elk, reference, v)));
    const { graph } = before[0]!;
    expect(await drawLine(elk, "a", graph, "device:hq-rt01", "device:br-rt01", "cable")).toBe(true);
    for (const [i, v] of ws().views.entries()) {
      const after = await planOf(elk, ws().facts, v);
      expect(after.auto).toEqual([]);
      for (const k of before[i]!.items) expect(after.grid[k], k).toEqual(before[i]!.grid[k]);
    }
    undo();
    expect(ws().facts).toEqual(reference);
    expect(shown().cells).toEqual([]);
  });

  it("deletes an element, keeping the rest in place", async () => {
    const { graph } = await planOf(elk, reference, shown());
    await deleteElement(elk, "a", graph, "cloud:internet");
    expect((ws().facts as { clouds?: unknown[] }).clouds ?? []).toHaveLength(0);
    expect(shown().cells.length).toBeGreaterThan(0);
  });

  it("renames an id in the facts and in the cells of every view", () => {
    ws().reset(reference, source, [view("a", { cells: [{ key: "device:hq-rt01", cell: { row: 0, column: 0 } }] }), view("b", { cells: [{ key: "device:hq-rt01", cell: { row: 1, column: 0 } }] })]);
    const index = (reference as { devices: { id: string }[] }).devices.findIndex((d) => d.id === "hq-rt01");
    renameElement("devices", index, "hq-rt99");
    expect(ws().views.map((v) => v.cells[0]!.key)).toEqual(["device:hq-rt99", "device:hq-rt99"]);
  });

  it("renames the cell of a ? at a renamed interface", () => {
    const devices = (reference as { devices: { id: string; interfaces?: { id: string }[] }[] }).devices;
    const d = devices.findIndex((x) => (x.interfaces?.length ?? 0) > 0);
    const dev = devices[d]!.id;
    const iface = devices[d]!.interfaces![0]!.id;
    ws().reset(reference, source, [view("a", { cells: [{ key: `unknown:${dev}/${iface}`, cell: { row: 0, column: 0 } }] })]);
    renameIface(d, 0, "zz");
    expect(shown().cells[0]!.key).toBe(`unknown:${dev}/zz`);
  });
});

describe("views", () => {
  it("adds views with distinct titles, and shows the new one", () => {
    const id = addView("a");
    expect(ws().views.find((v) => v.id === id)!.title).toBe("a 2");
    expect(session().activeView).toBe(id);
    expect(freeTitle(ws().views, "c")).toBe("c");
  });

  it("removes a view and shows the next", () => {
    removeView("a");
    expect(ws().views.map((v) => v.id)).toEqual(["b"]);
    expect(session().activeView).toBe("b");
  });

  it("shows the view an undone step changed, unless it is shown", () => {
    editView("b", { show: { segments: [] } });
    undo();
    expect(session().activeView).toBe("b");
    redo();
    expect(session().activeView).toBe("b");
    editView("a", { title: "x" });
    editView("b", { title: "x" });
    expect(ws().views.map((v) => v.title)).toEqual(["x", "x 2"]);
    session().setActiveView("b");
    undo();
    expect(session().activeView).toBe("b");
  });
});
