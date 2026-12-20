// The row and column of each element drawn (spec layout/spec.md §3, P-1 to P-6).
import type { Board, BoardItem, Key } from "@/shared/board";
import type { Cell, Grid } from "@/shared/grid";

export interface Resolved {
  /** The cell of each item drawn, in a frame that is not arranged automatically. */
  grid: Grid;
  /** Frames (null: the top) in which no item drawn has a cell: arranged automatically (P-3). */
  auto: (Key | null)[];
}

const isEnd = (i: BoardItem) => (i.kind === "unknown" || i.kind === "none" || i.kind === "missing") && !i.loose;

/** The frames, the top first, then as listed (parents before their children). */
function frameKeys(board: Board): (Key | null)[] {
  return [null, ...board.frames.map((f) => f.key)];
}

/**
 * `drawn`: the items drawn (placement/visible). `cells`: the view's cells in the order written.
 */
export function resolve(board: Board, drawn: ReadonlySet<Key>, cells: readonly { key: Key; cell: Cell }[]): Resolved {
  // P-1: the first cell of an element; P-2: only elements drawn.
  const written = new Map<Key, Cell>();
  for (const { key, cell } of cells) if (drawn.has(key) && !written.has(key)) written.set(key, cell);

  const grid: Grid = {};
  const auto: (Key | null)[] = [];
  for (const frame of frameKeys(board)) {
    // In the spec's element order.
    const members = board.items.filter((i) => i.frame === frame && drawn.has(i.key));
    if (members.length === 0) continue;
    // P-3: no cell in the frame: arranged automatically.
    if (!members.some((i) => written.has(i.key))) {
      auto.push(frame);
      continue;
    }
    const taken = new Set<string>();
    const at = (c: Cell) => `${c.row}/${c.column}`;
    const place = (key: Key, c: Cell) => {
      grid[key] = c;
      taken.add(at(c));
    };
    /** The nearest free column at or right of `c`, on its row. */
    const freeFrom = (c: Cell): Cell => {
      let column = c.column;
      while (taken.has(`${c.row}/${column}`)) column++;
      return { row: c.row, column };
    };

    // P-4: a cell pointed at by several elements goes to the first in element order; the others
    // move to the nearest free column on the right, in element order.
    const withCell = members.filter((i) => written.has(i.key));
    const first = new Map<string, Key>();
    for (const i of withCell) if (!first.has(at(written.get(i.key)!))) first.set(at(written.get(i.key)!), i.key);
    for (const [, key] of first) place(key, written.get(key)!);
    for (const i of withCell) if (grid[i.key] === undefined) place(i.key, freeFrom(written.get(i.key)!));

    // P-5: elements without a cell (but "?" / "×") go on a new row below the lowest one used.
    const bottom = Math.max(...Object.keys(grid).filter((k) => members.some((m) => m.key === k)).map((k) => grid[k]!.row));
    let column = 0;
    for (const i of members) {
      if (grid[i.key] !== undefined || (isEnd(i) && i.anchor !== undefined && members.some((m) => m.key === i.anchor))) continue;
      place(i.key, { row: bottom + 1, column: column++ });
    }

    // P-6: a "?" / "×" without a cell goes one row below the device at the other end, in its
    // column if free, else the nearest free column on the right.
    for (const i of members) {
      if (grid[i.key] !== undefined) continue;
      const anchor = grid[i.anchor!]!;
      place(i.key, freeFrom({ row: anchor.row + 1, column: anchor.column }));
    }
  }
  return { grid, auto };
}
