// Dragging and dropping: an element moved in the view shown, or a part dropped from
// the parts list. A drop sets the element's row and column (and maybe its area, or an area's
// parent), and fixes the cells of the frames it leaves and enters, so nothing else moves.
import type { Key } from "@/shared/board";
import type { Box, Grid } from "@/shared/grid";
import type { Scene } from "@/shared/scene";
import { UNASSIGNED } from "@/kinds/diagram/graph";
import { ITEM_REM } from "@/layout/frames";
import { frameAt, frameNear, framesWithin, type Point, placeAt } from "@/placement";
import type { DocOp } from "@/model/docop";
import { applyOps } from "@/model/docop";
import { addArea, addCloud, addDevice, type DeviceRole, setField } from "@/model/ops";
import { useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";
import { commit, serial } from "./commit";
import { isLooseKey, withCells } from "./cells";

export type Part = { kind: "area" } | { kind: "device"; role: DeviceRole } | { kind: "cloud" } | { kind: "unknown" } | { kind: "none" };

/** How far outside a frame a part from the parts list (or a loose "?" / "×") still goes into it, in rem. */
export const NEAR_REM = 2.5;

export interface Drop {
  /** Changes to the facts (an area, a parent). */
  ops: DocOp[];
  /** New cells in the view shown (the dropped element, and its frame's and the left frame's). */
  cells: Grid;
  /** For a "?" / "×" not connected yet: the area (id) it is now in; none at the top. */
  looseArea?: { key: Key; area: string | undefined };
  /** For the drop indicator: the frame it goes into (outlined when it changes) and the bar. */
  frame: Key | null;
  marker: Box;
  /** Where it will be drawn (its shadow while dragging). */
  ghost: Box;
}

const idOf = (scene: Scene, frame: Key | null) => (frame === null ? undefined : scene.board.items.find((i) => i.key === frame)?.id);

/** The cells of the members of `frames` as drawn: written so that they stay where they are. */
function cellsOf(scene: Scene, frames: readonly (Key | null)[]): Grid {
  const out: Grid = {};
  for (const i of scene.board.items) if (frames.includes(i.frame) && scene.grid[i.key]) out[i.key] = scene.grid[i.key]!;
  return out;
}

/**
 * What dropping `key` (shown at `box`) with its left edge at `point.x` and its middle at
 * `point.y` does; `pointer`: where the mouse is (an area goes into the frame under it).
 */
export function planDrop(scene: Scene, facts: unknown, key: Key, box: Box, point: Point, pointer: Point, rem: number): Drop | null {
  const item = scene.board.items.find((i) => i.key === key);
  if (!item) return null;
  const centre = { x: point.x + box.width / 2, y: point.y };
  const ops: DocOp[] = [];
  let frame: Key | null;
  let looseArea: Drop["looseArea"];

  if (scene.board.picking === "bus") {
    // Kind bus: one frame, and areas are not frames; nothing but the cell changes.
    if (item.kind !== "device" && item.kind !== "segment") return null;
    frame = null;
  } else if (item.kind === "area") {
    if (item.id === undefined || key === UNASSIGNED) return null;
    // Not into itself or a frame inside it (A-1), nor the unassigned frame.
    frame = frameAt(scene.board, scene.coords, pointer, new Set([...framesWithin(scene.board, key), UNASSIGNED]));
    if (frame !== item.frame) {
      const parent = idOf(scene, frame);
      if (frame !== null && parent === undefined) return null;
      const index = scene.graph.areas.find((a) => a.key === key)!.index;
      ops.push(...setField(facts, ["areas", index, "parent"], parent));
    }
  } else if (item.kind === "device") {
    // Outside every frame: no area (the frame of devices without one).
    frame = frameAt(scene.board, scene.coords, centre) ?? UNASSIGNED;
    if (frame !== item.frame) {
      const index = scene.graph.nodes.find((n) => n.key === key && n.kind === "device") as { index: number } | undefined;
      if (!index) return null;
      if (frame === UNASSIGNED || frame === null) ops.push(...setField(facts, ["devices", index.index, "area"], undefined));
      else {
        const area = idOf(scene, frame);
        if (area === undefined) return null;
        ops.push(...setField(facts, ["devices", index.index, "area"], area));
      }
    }
  } else if (item.kind === "cloud") {
    frame = null;
  } else if (item.loose) {
    const hit = frameNear(scene.board, scene.coords, centre, NEAR_REM * rem);
    frame = hit === UNASSIGNED ? null : hit;
    if (frame !== null && idOf(scene, frame) === undefined) return null;
    if (frame !== item.frame) looseArea = { key, area: idOf(scene, frame) };
  } else {
    // A "?" / "×" with a link goes with its device.
    return null;
  }

  // A bus is as wide as what it is stretched across: its column is the one under the pointer.
  const deviceWidth = ITEM_REM.device.width * rem;
  const [size, at] = item.span ? [{ width: deviceWidth, height: box.height }, { x: pointer.x - deviceWidth / 2, y: point.y }] : [box, point];
  const placed = placeAt(scene.board, scene.grid, scene.coords, frame, key, size, at);
  const cells = { ...cellsOf(scene, [frame, item.frame]), ...placed.moved, [key]: placed.cell };
  return { ops, cells, ...(looseArea ? { looseArea } : {}), frame, marker: placed.marker, ghost: placed.ghost };
}

/** Applies a drop in view `view`: one step in the history (the loose cells stay on screen). */
export const applyDrop = serial(applyDropNow);

async function applyDropNow(view: string, drop: Drop, extra: DocOp[] = []): Promise<void> {
  const session = useSession.getState();
  if (drop.looseArea) session.placeLoose(view, drop.looseArea.key, drop.looseArea.area, drop.cells[drop.looseArea.key]);
  for (const [key, cell] of Object.entries(drop.cells)) if (isLooseKey(key) && key !== drop.looseArea?.key) session.placeLoose(view, key, session.loose[view]?.areas[key], cell);
  const ops = [...extra, ...drop.ops];
  const changesView = Object.keys(drop.cells).some((k) => !isLooseKey(k));
  if (ops.length === 0 && !changesView) return;
  await commit(ops, changesView ? (views) => views.map((v) => (v.id === view ? withCells(v, drop.cells) : v)) : undefined);
}

/** The key and size a new part would have. */
function newItem(part: Part, rem: number): { kind: "area" | "device" | "cloud" | "unknown" | "none"; size: { width: number; height: number } } {
  const r = ITEM_REM[part.kind];
  return { kind: part.kind, size: { width: r.width * rem, height: r.height * rem } };
}

/** The scene with a new item `key` in `frame`, drawn at `box`: a part dropped is placed as if moved there. */
function withNew(scene: Scene, key: Key, kind: ReturnType<typeof newItem>["kind"], frame: Key | null, box: Box, loose: boolean, id?: string): Scene {
  return {
    ...scene,
    board: { ...scene.board, items: [...scene.board.items, { key, kind, frame, ...(id !== undefined ? { id } : {}), ...(loose ? { loose: true } : {}) }] },
    items: new Set([...scene.items, key]),
    coords: { ...scene.coords, [key]: box },
  };
}

/** The frame a part dropped at `centre` goes into. */
function partFrame(scene: Scene, part: Part, centre: Point, rem: number): Key | null {
  if (part.kind === "cloud") return null;
  if (part.kind === "area") return frameAt(scene.board, scene.coords, centre, new Set([UNASSIGNED]));
  const hit = frameNear(scene.board, scene.coords, centre, NEAR_REM * rem);
  return part.kind === "device" ? hit : hit === UNASSIGNED ? null : hit;
}

/**
 * Adds a part by a click, in view `view`: at the top, with no cell (it goes on a new
 * row at the bottom, spec P-5). Returns the new element's key.
 */
export const placePart = serial(async (view: string, part: Part): Promise<Key> => {
  if (part.kind === "unknown" || part.kind === "none") return useSession.getState().addLoose(view, part.kind);
  const facts = useWorkspace.getState().facts;
  const added = part.kind === "area" ? addArea(facts) : part.kind === "device" ? addDevice(facts, part.role) : addCloud(facts);
  await commit(added.ops);
  return `${part.kind}:${added.id}`;
});

/** What dropping a part at `centre` would do, for the drop indicator. */
export function previewPart(scene: Scene, facts: unknown, part: Part, centre: Point, rem: number): Drop | null {
  const { kind, size } = newItem(part, rem);
  const frame = partFrame(scene, part, centre, rem);
  const box = { x: centre.x - size.width / 2, y: centre.y - size.height / 2, ...size };
  const key = "new:part";
  return planDrop(withNew(scene, key, kind, frame, box, kind === "unknown" || kind === "none", "new"), facts, key, box, { x: box.x, y: centre.y }, centre, rem);
}

/**
 * Drops a part from the parts list at `centre` in view `view`: it goes into
 * the frame there (or just outside it) and at the place in its rows. Returns the new element's key.
 */
export const dropPart = serial(async (view: string, scene: Scene, part: Part, centre: Point, rem: number): Promise<Key> => {
  const facts = useWorkspace.getState().facts;
  const { kind, size } = newItem(part, rem);
  const frame = partFrame(scene, part, centre, rem);
  const area = frame === UNASSIGNED ? undefined : idOf(scene, frame);
  const box = { x: centre.x - size.width / 2, y: centre.y - size.height / 2, ...size };
  const at = { x: box.x, y: centre.y };

  if (part.kind === "unknown" || part.kind === "none") {
    const key = useSession.getState().addLoose(view, part.kind, area);
    const drop = planDrop(withNew(scene, key, kind, frame, box, true), facts, key, box, at, centre, rem);
    if (drop) await applyDropNow(view, { ...drop, looseArea: undefined });
    return key;
  }
  const added =
    part.kind === "area" ? addArea(facts, area) : part.kind === "device" ? addDevice(facts, part.role, area) : addCloud(facts);
  const key = `${part.kind}:${added.id}`;
  // The new element is placed as if moved there; adding it and placing it are one step.
  const drop = planDrop(withNew(scene, key, kind, frame, box, false, added.id), applyOps(facts, added.ops), key, box, at, centre, rem);
  await applyDropNow(view, drop ? { ...drop, ops: [] } : { ops: [], cells: {}, frame, marker: box, ghost: box }, added.ops);
  return key;
});
