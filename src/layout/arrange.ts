// Frames arranged automatically (spec P-3): ELK decides their rows and the order on
// each row, from the links; their cells are then read back (placement.fromCoords). Sizes are fixed:
// rows and orders do not depend on them, so a view not shown is arranged the same way.
import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api";
import type { Board, Key } from "@/shared/board";
import type { Coords } from "@/shared/grid";
import { type Elk, framesOf, ITEM_REM, ITEM_SPACING_REM, linksIn, ROW_SPACING_REM } from "./frames";

/** Fixed sizes: 1rem = 16px (any value gives the same rows and orders). */
const REM = 16;

/**
 * Where ELK puts the members of each frame in `auto` (null: the top), relative to that frame.
 * `drawn` and `links`: what the view draws (placement.visible).
 */
export async function autoArrange(
  elk: Elk,
  board: Board,
  auto: readonly (Key | null)[],
  drawn: ReadonlySet<Key>,
  links: ReadonlySet<Key>,
): Promise<Coords> {
  const frames = framesOf(board, drawn);
  // A member is as near the outside as the nearest linked thing in it (a frame has no depth of its
  // own; an item without links would make every frame holding it look as near as a cloud).
  const linked = new Set(board.links.flatMap((l) => [l.source, l.target]));
  const frameOf = new Map(board.items.map((i) => [i.key, i.frame]));
  const depth = new Map<Key, number>();
  for (const i of board.items) {
    const d = board.depth[i.key];
    if (d === undefined || !linked.has(i.key)) continue;
    for (let k: Key | null = i.key; k !== null; k = frameOf.get(k) ?? null) depth.set(k, Math.min(depth.get(k) ?? Infinity, d));
  }
  const coords: Coords = {};
  for (const frame of auto) {
    const members = frames.members(frame);
    if (members.length === 0) continue;
    // The nearer end of a link goes up: ELK puts an edge's source above its target.
    const edges: ElkExtendedEdge[] = linksIn(board, frames, frame, links).map(([a, b], n) => {
      const [from, to] = (depth.get(b) ?? 0) < (depth.get(a) ?? 0) ? [b, a] : [a, b];
      return { id: `e${n}`, sources: [from], targets: [to] };
    });
    const graph: ElkNode = {
      id: "frame",
      layoutOptions: {
        "elk.algorithm": "layered",
        "elk.direction": "DOWN",
        "elk.separateConnectedComponents": "false",
        // Fewer crossings; on a tie, as written.
        "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
        "elk.spacing.nodeNode": String(ITEM_SPACING_REM * REM),
        "elk.layered.spacing.nodeNodeBetweenLayers": String(ROW_SPACING_REM * REM),
      },
      children: members.map((m) => ({ id: m.key, width: ITEM_REM[m.kind].width * REM, height: ITEM_REM[m.kind].height * REM })),
      edges,
    };
    const out = await elk.layout(graph);
    for (const c of out.children ?? []) coords[c.id] = { x: c.x ?? 0, y: c.y ?? 0, width: c.width ?? 0, height: c.height ?? 0 };
  }
  return coords;
}
