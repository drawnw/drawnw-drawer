// Where a dragged element goes: which frame, which row and which column, from where
// it is dropped. Coordinates -> frames and cells, like fromCoords.
import type { Board, Key } from "@/shared/board";
import type { Box, Cell, Coords, Grid } from "@/shared/grid";

export interface Point {
  x: number;
  y: number;
}

const inside = (b: Box, p: Point) => p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;

/** The innermost frame drawn at `point`, or null outside every frame. `except`: frames that cannot be it. */
export function frameAt(board: Board, coords: Coords, point: Point, except: ReadonlySet<Key> = new Set()): Key | null {
  // Frames are listed parents first: the last one holding the point is the innermost.
  let found: Key | null = null;
  for (const f of board.frames) {
    const b = coords[f.key];
    if (b && !except.has(f.key) && inside(b, point)) found = f.key;
  }
  return found;
}

/**
 * The frame at `point`; else the nearest one no further than `near` (frames fit what they hold,
 * so a drop just below the last row is just outside), the innermost on a tie; else null.
 */
export function frameNear(board: Board, coords: Coords, point: Point, near: number): Key | null {
  const at = frameAt(board, coords, point);
  if (at !== null || near <= 0) return at;
  let found: Key | null = null;
  let best = Infinity;
  for (const f of board.frames) {
    const b = coords[f.key];
    if (!b) continue;
    const d = Math.hypot(Math.max(b.x - point.x, 0, point.x - (b.x + b.width)), Math.max(b.y - point.y, 0, point.y - (b.y + b.height)));
    if (d <= near && d <= best) {
      found = f.key;
      best = d;
    }
  }
  return found;
}

/**
 * The frame a dragged element goes into, when it is in `own`: the innermost frame at
 * `point`; but just outside `own` on its right or bottom (within `near`), still `own`, so that a
 * new column or row can be made at its end (frames fit what they hold, so there is no room for it
 * inside). That holds where the point is in a frame holding `own`, or in none; inside any other
 * frame, it goes into that frame. `except`: frames that cannot be it.
 */
export function frameFrom(board: Board, coords: Coords, own: Key | null, point: Point, near: number, except: ReadonlySet<Key> = new Set()): Key | null {
  const at = frameAt(board, coords, point, except);
  const b = own !== null ? coords[own] : undefined;
  if (own === null || !b || at === own || except.has(own)) return at;
  const holding = new Set<Key | null>([null]);
  for (let f: Key | null = board.frames.find((x) => x.key === own)?.parent ?? null; f !== null; f = board.frames.find((x) => x.key === f)?.parent ?? null) holding.add(f);
  const beside = point.x >= b.x && point.x <= b.x + b.width + near && point.y >= b.y && point.y <= b.y + b.height + near;
  return beside && holding.has(at) ? own : at;
}

/** The frame itself and every frame inside it. */
export function framesWithin(board: Board, frame: Key): Set<Key> {
  const out = new Set([frame]);
  for (const f of board.frames) if (f.parent !== null && out.has(f.parent)) out.add(f.key);
  return out;
}

export interface Placement {
  /** The moved element's cell. */
  cell: Cell;
  /** The new cells of the other members of the frame that moved to make room (a new row, a column taken). */
  moved: Grid;
  /** Where it goes, for the drop indicator: a vertical bar on a row, a horizontal one for a new row. */
  marker: Box;
}

/** Thickness of the drop indicator. */
export const BAR = 4;
const GAP = 12;

/**
 * The cell for `key` dropped in `frame` with its left edge at `point.x` and its middle at
 * `point.y`:
 * - on a row whose height holds the point, else on a new row between the rows (the rows below move down).
 *   Moved within its frame, its own row is one of them, though it be alone there
 * - in the column at its left edge: a free column is taken; a column taken is taken from its
 *   element, which moves right with the rest of the row. With its centre right of everything in
 *   the frame, in a new column after the last
 * Columns are told by the left edges of what is drawn, as items of one column share their left edge.
 */
export function placeAt(board: Board, grid: Grid, coords: Coords, frame: Key | null, key: Key, size: { width: number; height: number }, point: Point): Placement {
  const members = board.items
    .filter((i) => i.frame === frame && i.key !== key && grid[i.key] !== undefined && coords[i.key] !== undefined)
    .map((i) => ({ key: i.key, cell: grid[i.key]!, box: coords[i.key]! }));

  // Moved within its frame, where it is now counts for its row: alone on a row, it can still be
  // moved along it (not taken for a new row).
  const self = board.items.find((i) => i.key === key)?.frame === frame && grid[key] && coords[key] ? [{ key, cell: grid[key]!, box: coords[key]! }] : [];
  const banded = [...members, ...self];
  // Rows as drawn: the band from the top of the highest member to the bottom of the lowest.
  const rows = [...new Set(banded.map((m) => m.cell.row))].sort((a, b) => a - b);
  const band = (r: number) => {
    const on = banded.filter((m) => m.cell.row === r);
    return { top: Math.min(...on.map((m) => m.box.y)), bottom: Math.max(...on.map((m) => m.box.y + m.box.height)) };
  };
  const moved: Grid = {};
  let row = rows.find((r) => point.y >= band(r).top && point.y <= band(r).bottom);
  let newRow: Box | undefined;
  if (row === undefined) {
    // A new row: after the rows above the point; the rows below move down by one.
    const above = rows.filter((r) => band(r).bottom < point.y);
    const below = rows.filter((r) => band(r).top > point.y);
    row = above.length > 0 ? above[above.length - 1]! + 1 : (rows[0] ?? 0);
    for (const m of members) if (m.cell.row >= row) moved[m.key] = { row: m.cell.row + 1, column: m.cell.column };
    const top = above.length > 0 ? band(above[above.length - 1]!).bottom : undefined;
    const bottom = below.length > 0 ? band(below[0]!).top : undefined;
    const y = top !== undefined && bottom !== undefined ? (top + bottom) / 2 : top !== undefined ? top + GAP : bottom !== undefined ? bottom - GAP : point.y;
    newRow = { x: 0, y: y - BAR / 2, width: 0, height: BAR };
  }

  // Columns as drawn: the left edge of column c, from a member and the step between columns.
  const byColumn = [...members].sort((a, b) => a.cell.column - b.cell.column);
  const first = byColumn[0];
  const last = byColumn[byColumn.length - 1];
  const step =
    first && last && last.cell.column > first.cell.column
      ? (last.box.x - first.box.x) / (last.cell.column - first.cell.column)
      : Math.max(size.width, ...members.map((m) => m.box.width)) + 4 * 16;
  const left = (c: number) => (first ? first.box.x + (c - first.cell.column) * step : point.x);
  // Its centre right of everything in the frame: a new column at the end.
  const end = members.length > 0 && point.x + size.width / 2 > Math.max(...members.map((m) => m.box.x + m.box.width));
  const near = first ? Math.max(0, Math.round((point.x - left(0)) / step)) : 0;
  const column = end ? Math.max(near, last!.cell.column + 1) : near;

  const onRow = members.filter((m) => (moved[m.key] ?? m.cell).row === row);
  if (onRow.some((m) => m.cell.column === column)) {
    for (const m of onRow) if (m.cell.column >= column) moved[m.key] = { row: (moved[m.key] ?? m.cell).row, column: m.cell.column + 1 };
  }

  const height = Math.max(size.height, ...onRow.map((m) => m.box.height));
  const xs = [...members.map((m) => m.box.x), point.x];
  const marker = newRow
    ? { ...newRow, x: Math.min(...xs), width: Math.max(...members.map((m) => m.box.x + m.box.width), point.x + size.width) - Math.min(...xs) }
    : { x: left(column) - GAP - BAR / 2, y: onRow[0]?.box.y ?? point.y - size.height / 2, width: BAR, height };
  return { cell: { row, column }, moved, marker };
}
