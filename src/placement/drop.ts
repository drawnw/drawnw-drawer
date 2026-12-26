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
  /**
   * Where it goes, for the drop indicator: a vertical bar on a row, a horizontal one for a new row.
   * Kept inside the frame, though a new column or row is outside it until the frame grows.
   */
  marker: Box;
  /**
   * Where it will be drawn, for its shadow: the cell's place, at its size now. Kept inside the
   * frame like the marker: at the frame's right or bottom edge for a new column or row at its end
   * (outside the frame until it grows).
   */
  ghost: Box;
}

/** Thickness of the drop indicator. */
export const BAR = 4;
const GAP = 12;
/** How far inside its frame's edge a drop indicator is kept. */
const INSET = 6;
/** As layout/ lays columns out (px at 1rem = 16px): the gap between two, and the width of one without items. */
const COLUMN_GAP = 4 * 16;
const EMPTY_COLUMN = 6 * 16;

/**
 * The cell for `key` dropped in `frame` with its left edge at `point.x` and its middle at
 * `point.y`:
 * - on a row whose height holds the point, else on a new row between the rows (the rows below move down).
 *   Moved within its frame, its own row is one of them, though it be alone there
 * - in the column under its centre: a free column is taken; a column taken is taken from its
 *   element, which moves right with the rest of the row. With its centre right of everything in
 *   the frame, in a new column after the last
 * Columns are told by the centres and widths of what is drawn, as items of one column share their
 * centre and the column is as wide as the widest of them.
 */
export function placeAt(board: Board, grid: Grid, coords: Coords, frame: Key | null, key: Key, size: { width: number; height: number }, point: Point): Placement {
  const members = board.items
    .filter((i) => i.frame === frame && i.key !== key && grid[i.key] !== undefined && coords[i.key] !== undefined)
    .map((i) => ({ key: i.key, cell: grid[i.key]!, box: coords[i.key]!, span: i.span !== undefined }));

  // Moved within its frame, where it is now counts for its row: alone on a row, it can still be
  // moved along it (not taken for a new row).
  const own = board.items.find((i) => i.key === key);
  const self = own?.frame === frame && grid[key] && coords[key] ? [{ key, cell: grid[key]!, box: coords[key]!, span: own.span !== undefined }] : [];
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
  /** For a new row: where the ghost's middle goes (a row's spacing below the row above, or above the row below). */
  let newMiddle: number | undefined;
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
    // The spacing of rows, as drawn between two of them (else a usual one).
    const gaps = rows.slice(1).map((r, i) => band(r).top - band(rows[i]!).bottom);
    const spacing = gaps.length > 0 ? Math.min(...gaps) : 3.5 * 16;
    newMiddle = top !== undefined ? top + spacing + size.height / 2 : bottom !== undefined ? bottom - spacing - size.height / 2 : point.y;
  }

  // Columns as drawn (as layout/coords.ts lays them out): each as wide as the widest in it, a
  // column without items as wide as a device, a gap apart; items are centred on their column.
  // A bus, stretched across others, tells nothing of its column.
  const columns = new Map<number, { centre: number; width: number }>();
  for (const m of banded) {
    if (m.span) continue;
    const c = columns.get(m.cell.column);
    if (!c || m.box.width > c.width) columns.set(m.cell.column, { centre: m.box.x + m.box.width / 2, width: m.box.width });
  }
  const known = [...columns.keys()].sort((a, b) => a - b);
  const widthOf = (c: number) => columns.get(c)?.width ?? EMPTY_COLUMN;
  /** The left edge of column c, walking from the first column drawn. */
  const left = (c: number) => {
    if (known.length === 0) return point.x;
    const k = known[0]!;
    const from = columns.get(k)!;
    let x = from.centre - from.width / 2;
    for (let i = k; i < c; i++) x += widthOf(i) + COLUMN_GAP;
    for (let i = k; i > c; i--) x -= widthOf(i - 1) + COLUMN_GAP;
    return x;
  };
  const last = Math.max(-1, ...members.map((m) => m.cell.column));
  // The column its centre is over (half a gap either side counts), else the nearest.
  const middleX = point.x + size.width / 2;
  let near = 0;
  while (near <= last && middleX > left(near) + widthOf(near) + COLUMN_GAP / 2) near++;
  // Its centre right of everything in the frame: a new column at the end.
  const sized = members.filter((m) => !m.span);
  const end = sized.length > 0 && middleX > Math.max(...sized.map((m) => m.box.x + m.box.width));
  const column = end ? Math.max(near, last + 1) : Math.min(near, last + 1);

  const onRow = members.filter((m) => (moved[m.key] ?? m.cell).row === row);
  if (onRow.some((m) => m.cell.column === column)) {
    for (const m of onRow) if (m.cell.column >= column) moved[m.key] = { row: (moved[m.key] ?? m.cell).row, column: m.cell.column + 1 };
  }

  // Items of a row are centred on it.
  const existing = newRow === undefined && rows.includes(row);
  const middle = existing ? (band(row).top + band(row).bottom) / 2 : point.y;
  const height = Math.max(size.height, existing ? band(row).bottom - band(row).top : 0);
  const xs = [...members.map((m) => m.box.x), point.x];
  let marker = newRow
    ? { ...newRow, x: Math.min(...xs), width: Math.max(...members.map((m) => m.box.x + m.box.width), point.x + size.width) - Math.min(...xs) }
    : { x: left(column) - GAP - BAR / 2, y: middle - height / 2, width: BAR, height };
  // Centred on its column, which it widens if it is wider.
  const ghostX = known.length > 0 ? left(column) + Math.max(0, (columns.get(column)?.width ?? 0) - size.width) / 2 : point.x;
  let ghost = { x: ghostX, y: (newMiddle ?? middle) - size.height / 2, width: size.width, height: size.height };
  // Inside the frame: a new column or row at its end is outside it until it grows, so the shadow
  // and the bar are drawn at its right or bottom edge, together.
  const fb = frame !== null ? coords[frame] : undefined;
  if (fb) {
    const dx = Math.min(0, fb.x + fb.width - INSET - (ghost.x + ghost.width));
    const dy = Math.min(0, fb.y + fb.height - INSET - (ghost.y + ghost.height));
    // A column: the shadow at the right edge, the bar left of it as usual.
    ghost = { ...ghost, x: ghost.x + dx };
    if (!newRow) marker = { ...marker, x: marker.x + dx, y: marker.y + dy };
    const x = Math.max(fb.x + INSET, Math.min(marker.x, fb.x + fb.width - INSET - marker.width));
    const y = Math.max(fb.y + INSET, Math.min(marker.y, fb.y + fb.height - INSET - marker.height));
    marker = { x, y, width: Math.min(marker.width, fb.width - 2 * INSET), height: marker.height };
    // A row: the bar at the bottom edge (under the last row), the shadow just above it.
    if (dy < 0) ghost = { ...ghost, y: newRow ? marker.y - 2 - ghost.height : ghost.y + dy };
  }
  return { cell: { row, column }, moved, marker, ghost };
}
