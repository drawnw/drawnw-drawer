// Which side of its device each port will be on, known before the coordinates: a
// device is measured with its port names on these sides, and placed at that size.
import type { Board, Key } from "@/shared/board";
import type { Graph, Side } from "@/shared/drawing";
import type { Grid } from "@/shared/grid";

/**
 * By `<node key>#<interface>`: two ends on one row of one frame face each other (left / right);
 * otherwise the upper one (the lower row in one frame, else the one nearer the outside) is joined
 * at its bottom, the other at its top.
 */
export function predictSides(graph: Graph, board: Board, grid: Grid, links: ReadonlySet<Key>): Record<string, Side> {
  const frameOf = new Map(board.items.map((i) => [i.key, i.frame]));
  const out: Record<string, Side> = {};
  const set = (node: Key, port: string | undefined, side: Side) => {
    if (port !== undefined) out[`${node}#${port}`] = side;
  };
  for (const e of graph.edges) {
    if (!links.has(e.key)) continue;
    const a = grid[e.source];
    const b = grid[e.target];
    const together = a && b && frameOf.get(e.source) === frameOf.get(e.target);
    if (together && a.row === b.row) {
      const right = b.column > a.column;
      set(e.source, e.sourcePort, right ? "right" : "left");
      set(e.target, e.targetPort, right ? "left" : "right");
      continue;
    }
    const sourceUp = together ? a.row < b.row : (board.depth[e.source] ?? 0) <= (board.depth[e.target] ?? 0);
    set(e.source, e.sourcePort, sourceUp ? "bottom" : "top");
    set(e.target, e.targetPort, sourceUp ? "top" : "bottom");
  }
  return out;
}
