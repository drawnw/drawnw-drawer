// What a view draws (spec layout/spec.md §2, S-1 to S-6), from the board of its kind.
import type { Board, BoardItem, Key } from "@/shared/board";
import type { Filter, Show } from "@/shared/view";

export interface Visible {
  /** Items drawn: areas (frames), devices, clouds, "?" / "×". */
  items: Set<Key>;
  /** Links drawn. */
  links: Set<Key>;
}

/** The frame and its descendants, by frame key. */
function descendants(board: Board): Map<Key, Set<Key>> {
  const children = new Map<Key, Key[]>();
  for (const f of board.frames) if (f.parent !== null) children.set(f.parent, [...(children.get(f.parent) ?? []), f.key]);
  const out = new Map<Key, Set<Key>>();
  const walk = (k: Key, into: Set<Key>) => {
    into.add(k);
    for (const c of children.get(k) ?? []) walk(c, into);
  };
  for (const f of board.frames) {
    const set = new Set<Key>();
    walk(f.key, set);
    out.set(f.key, set);
  }
  return out;
}

/**
 * Items a filter picks (any condition): devices by role, areas by id with their descendants and
 * the devices in them, devices and clouds by id. Ids that name nothing pick nothing (S-6).
 */
function picked(board: Board, filter: Filter, down: Map<Key, Set<Key>>): Set<Key> {
  const out = new Set<Key>();
  const areas = new Set<Key>();
  for (const i of board.items) {
    if (i.kind === "area" && i.id !== undefined && filter.areas?.includes(i.id)) for (const k of down.get(i.key) ?? [i.key]) areas.add(k);
  }
  for (const i of board.items) {
    if (areas.has(i.key)) out.add(i.key);
    if (i.kind === "device" && ((i.role !== undefined && filter.roles?.includes(i.role)) || (i.id !== undefined && filter.devices?.includes(i.id)))) out.add(i.key);
    if (i.kind === "device" && i.frame !== null && areas.has(i.frame)) out.add(i.key);
    if (i.kind === "cloud" && i.id !== undefined && filter.clouds?.includes(i.id)) out.add(i.key);
  }
  return out;
}

const isNode = (i: BoardItem) => i.kind === "area" || i.kind === "device" || i.kind === "cloud";

export function visible(board: Board, show: Show): Visible {
  const down = descendants(board);
  // S-1: the candidates. S-2: less what `exclude` picks (an area takes its contents with it).
  const candidates = show.include ? picked(board, show.include, down) : new Set(board.items.filter(isNode).map((i) => i.key));
  const excluded = show.exclude ? picked(board, show.exclude, down) : new Set<Key>();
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
