// Which side of its device each port will be on, known before the coordinates: a
// device is measured with its port names on these sides, and placed at that size.
import type { Board, Key } from "@/shared/board";
import type { Graph, Side } from "@/shared/drawing";
import type { Grid } from "@/shared/grid";

/**
 * By `<node key>#<interface>`. The two ends are compared in the innermost frame holding both, by
 * the cells of what holds each there (the end itself, or the frame it is in): on one row they face
 * each other (left / right); otherwise the one on the upper row is joined at its bottom, the other
 * at its top. Without cells, the end nearer the outside is the upper one.
 */
export function predictSides(graph: Graph, board: Board, grid: Grid, links: ReadonlySet<Key>): Record<string, Side> {
  const parent = new Map<Key, Key | null>([...board.frames.map((f) => [f.key, f.parent] as const), ...board.items.map((i) => [i.key, i.frame] as const)]);
  /** The key and its frames, inside out, ending with null (the top). */
  const chain = (key: Key): (Key | null)[] => {
    const out: (Key | null)[] = [key];
    for (let k = parent.get(key) ?? null; k !== null; k = parent.get(k) ?? null) out.push(k);
    return [...out, null];
  };
  /** What holds `a` and `b` in their innermost common frame. */
  const holders = (a: Key, b: Key): [Key, Key] | undefined => {
    const ca = chain(a);
    const cb = chain(b);
    for (let i = 1; i < ca.length; i++) {
      const j = cb.indexOf(ca[i]!);
      if (j > 0) return [ca[i - 1] as Key, cb[j - 1] as Key];
    }
    return undefined;
  };
  const out: Record<string, Side> = {};
  const set = (node: Key, port: string | undefined, side: Side) => {
    if (port !== undefined) out[`${node}#${port}`] = side;
  };
  for (const e of graph.edges) {
    if (!links.has(e.key)) continue;
    const h = holders(e.source, e.target);
    const a = h && grid[h[0]];
    const b = h && grid[h[1]];
    if (a && b && a.row === b.row && h[0] !== h[1]) {
      const right = b.column > a.column;
      set(e.source, e.sourcePort, right ? "right" : "left");
      set(e.target, e.targetPort, right ? "left" : "right");
      continue;
    }
    const sourceUp = a && b && a.row !== b.row ? a.row < b.row : (board.depth[e.source] ?? 0) <= (board.depth[e.target] ?? 0);
    set(e.source, e.sourcePort, sourceUp ? "bottom" : "top");
    set(e.target, e.targetPort, sourceUp ? "top" : "bottom");
  }
  return out;
}
