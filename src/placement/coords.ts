// Coordinates -> rows and columns: the only way back from where things are drawn to cells
//. Used for frames arranged automatically, which have no cells of their own.
import type { Board, Key } from "@/shared/board";
import type { Box, Coords, Grid } from "@/shared/grid";

const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/**
 * The cells of the items of `frames` (null: the top), as they are drawn: rows from the top by
 * their middles (an item is on a row when its middle is level with the first of the row), and
 * columns from the left on each row.
 */
export function fromCoords(board: Board, frames: readonly (Key | null)[], coords: Coords): Grid {
  const grid: Grid = {};
  for (const frame of frames) {
    const members = board.items
      .filter((i) => i.frame === frame && coords[i.key] !== undefined)
      .map((i) => ({ key: i.key, box: coords[i.key]! }))
      .sort((a, b) => centre(a.box).y - centre(b.box).y);
    const rows: { key: Key; box: Box }[][] = [];
    for (const m of members) {
      const last = rows[rows.length - 1];
      const head = last?.[0]?.box;
      const y = centre(m.box).y;
      if (last && head && y > head.y && y < head.y + head.height) last.push(m);
      else rows.push([m]);
    }
    rows.forEach((row, r) => {
      row.sort((a, b) => centre(a.box).x - centre(b.box).x).forEach((m, c) => (grid[m.key] = { row: r, column: c }));
    });
  }
  return grid;
}
