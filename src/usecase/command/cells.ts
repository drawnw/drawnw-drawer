// Changing the cells of views: the cells written in the file, and those of the "?" / "×" not
// connected yet, which are kept on screen only.
import type { Key } from "@/shared/board";
import type { Grid } from "@/shared/grid";
import type { View } from "@/shared/view";
import { UNASSIGNED } from "@/kinds/diagram/graph";

export const isLooseKey = (key: Key) => key.startsWith("loose:");

/**
 * `view` with the cells of `grid` (cells of those keys replaced, others kept, in order). The frame
 * of devices without an area has none: it cannot be named in a file, so it is always placed by the
 * rules (spec P-5), the same before and after saving.
 */
export function withCells(view: View, grid: Grid): View {
  const keys = Object.keys(grid).filter((k) => !isLooseKey(k) && k !== UNASSIGNED);
  if (keys.length === 0) return view;
  return {
    ...view,
    cells: [...view.cells.filter((c) => !keys.includes(c.key)), ...keys.map((key) => ({ key, cell: grid[key]! }))],
  };
}

/** `view` with keys renamed (an element's id changed). */
export function renameCells(view: View, rename: (key: Key) => Key): View {
  let changed = false;
  const cells = view.cells.map((c) => {
    const key = rename(c.key);
    if (key === c.key) return c;
    changed = true;
    return { ...c, key };
  });
  return changed ? { ...view, cells } : view;
}
