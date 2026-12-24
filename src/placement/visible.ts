// What a view draws (spec layout/spec.md §2, S-1 to S-6; kind bus §4 B-1 to B-4), from the board of its kind.
import type { Board, BoardItem, Key } from "@/shared/board";
import type { Filter, Show } from "@/shared/view";

export interface Visible {
  /** Items drawn: areas (frames), devices, clouds, buses, "?" / "×". */
  items: Set<Key>;
  /** Links drawn. */
  links: Set<Key>;
}

/** The areas, by key: where areas are frames, the frames (with the ids of their items). */
function areaTree(board: Board): { key: Key; id?: string; parent: Key | null }[] {
  if (board.areas) return board.areas;
  const ids = new Map(board.items.filter((i) => i.kind === "area").map((i) => [i.key, i.id]));
  return board.frames.map((f) => ({ key: f.key, id: ids.get(f.key), parent: f.parent }));
}

/**
 * Items a filter picks (any condition): devices by role, areas by id with their descendants and
 * the devices in them, devices and clouds by id. Ids that name nothing pick nothing (S-6).
 */
function picked(board: Board, filter: Filter): Set<Key> {
  const tree = areaTree(board);
  const children = new Map<Key, Key[]>();
  for (const a of tree) if (a.parent !== null) children.set(a.parent, [...(children.get(a.parent) ?? []), a.key]);
  const areas = new Set<Key>();
  const walk = (k: Key) => {
    if (areas.has(k)) return;
    areas.add(k);
    for (const c of children.get(k) ?? []) walk(c);
  };
  for (const a of tree) if (a.id !== undefined && filter.areas?.includes(a.id)) walk(a.key);
  const out = new Set<Key>();
  for (const i of board.items) {
    if (areas.has(i.key)) out.add(i.key);
    // A device is in its frame, or (kind bus) in the area it names.
    const home = i.area ?? i.frame;
    if (i.kind === "device" && ((i.role !== undefined && filter.roles?.includes(i.role)) || (i.id !== undefined && filter.devices?.includes(i.id)))) out.add(i.key);
    if (i.kind === "device" && home !== null && areas.has(home)) out.add(i.key);
    if (i.kind === "cloud" && i.id !== undefined && filter.clouds?.includes(i.id)) out.add(i.key);
  }
  return out;
}

const isNode = (i: BoardItem) => i.kind === "area" || i.kind === "device" || i.kind === "cloud";

export function visible(board: Board, show: Show): Visible {
  return board.picking === "bus" ? busVisible(board, show) : diagramVisible(board, show);
}

/** Kind bus (§4 bus): the buses in `show.segments` (B-1), and the devices picked that are joined to one (B-2, B-4). */
function busVisible(board: Board, show: Show): Visible {
  const buses = new Set(board.items.filter((i) => i.kind === "segment" && i.id !== undefined && show.segments?.includes(i.id)).map((i) => i.key));
  const devices = board.items.filter((i) => i.kind === "device").map((i) => i.key);
  const candidates = show.include ? picked(board, show.include) : new Set(devices);
  const excluded = show.exclude ? picked(board, show.exclude) : new Set<Key>();
  const items = new Set(buses);
  const links = new Set<Key>();
  // B-3: nothing else is drawn, whatever `show.links` says.
  for (const l of board.links) {
    if (!buses.has(l.target) || !candidates.has(l.source) || excluded.has(l.source)) continue;
    links.add(l.key);
    items.add(l.source);
  }
  return { items, links };
}

function diagramVisible(board: Board, show: Show): Visible {
  // S-1: the candidates. S-2: less what `exclude` picks (an area takes its contents with it).
  const candidates = show.include ? picked(board, show.include) : new Set(board.items.filter(isNode).map((i) => i.key));
  const excluded = show.exclude ? picked(board, show.exclude) : new Set<Key>();
  const items = new Set([...candidates].filter((k) => !excluded.has(k)));

  // S-4: a link is drawn when its type is shown and every device / cloud end is drawn; a "?" / "×"
  // (or a missing end) with it.
  const byKey = new Map(board.items.map((i) => [i.key, i]));
  const links = new Set<Key>();
  for (const l of board.links) {
    if (show.links && (l.type === undefined || !show.links.includes(l.type as never))) continue;
    const ends = [byKey.get(l.source), byKey.get(l.target)];
    if (ends.every((e) => e === undefined || !isNode(e) || items.has(e.key))) {
      links.add(l.key);
      for (const e of ends) if (e && !isNode(e)) items.add(e.key);
    }
  }
  // "?" / "×" placed from the parts list (not saved, no link): drawn where they were put.
  for (const i of board.items) if (i.loose) items.add(i.key);

  // S-3: the frames holding something drawn are drawn, with their ancestors (not those excluded).
  const frameOf = new Map(board.items.map((i) => [i.key, i.frame]));
  const parentOf = new Map(board.frames.map((f) => [f.key, f.parent]));
  for (const k of [...items]) {
    for (let f = frameOf.get(k) ?? null; f !== null && !excluded.has(f); f = parentOf.get(f) ?? null) items.add(f);
  }
  return { items, links };
}
