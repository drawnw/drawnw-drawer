// Rows and columns -> coordinates. Each frame is laid out on its own, the innermost
// first, so its size is known when the frame it is in is laid out: rows go to ELK as partitions,
// columns as positions it keeps (each column as wide as the widest in it), so items of a column
// share their centre. Links are not given to ELK: rows and positions say all that it needs.
import type { ElkNode } from "elkjs/lib/elk-api";
import type { Board, Key } from "@/shared/board";
import type { Coords, Grid, Size, Sizes } from "@/shared/grid";
import { type Elk, FRAME_PADDING_REM, framesOf, ITEM_REM, ITEM_SPACING_REM, linksIn, mostLines, rowSpacing } from "./frames";

export interface ToCoords {
  board: Board;
  /** The cell of every item drawn (frames arranged automatically included). */
  grid: Grid;
  drawn: ReadonlySet<Key>;
  /** Links drawn: rows are spaced for the lines leaving one member. */
  links: ReadonlySet<Key>;
  /** Measured sizes (devices); other items take their size in rem. */
  sizes: Sizes;
  /** The px of 1rem. */
  rem: number;
}

/** The absolute box of every item drawn and every frame drawn. */
export async function toCoords(elk: Elk, input: ToCoords): Promise<Coords> {
  const { board, grid, drawn, links, sizes, rem } = input;
  const frames = framesOf(board, drawn);
  const frameKeys = board.frames.map((f) => f.key).filter((k) => drawn.has(k));
  /** Laid-out size of each frame, and where its members are inside it. */
  const sizeOf = new Map<Key, Size>();
  const inside = new Map<Key | null, Coords>();

  const itemSize = (key: Key, kind: keyof typeof ITEM_REM): Size =>
    sizeOf.get(key) ?? sizes[key] ?? { width: ITEM_REM[kind].width * rem, height: ITEM_REM[kind].height * rem };

  const layOut = async (frame: Key | null) => {
    const members = frames.members(frame).filter((m) => grid[m.key] !== undefined);
    const top = frame === null;
    const pad = top ? { top: 0, left: 0, bottom: 0, right: 0 } : FRAME_PADDING_REM;
    // Rows without items are closed up.
    const rows = [...new Set(members.map((m) => grid[m.key]!.row))].sort((a, b) => a - b);
    // Each column is as wide as the widest in it (a column without items, as a device), and its
    // items are centred on it: a wide item widens its own column only.
    const widthOf = new Map<number, number>();
    for (const m of members) {
      const c = grid[m.key]!.column;
      widthOf.set(c, Math.max(widthOf.get(c) ?? 0, itemSize(m.key, m.kind).width));
    }
    const lastColumn = Math.max(-1, ...widthOf.keys());
    const columnLeft: number[] = [];
    for (let c = 0, x = 0; c <= lastColumn; c++) {
      columnLeft.push(x);
      x += (widthOf.get(c) ?? ITEM_REM.device.width * rem) + ITEM_SPACING_REM * rem;
    }
    const graph: ElkNode = {
      id: "frame",
      layoutOptions: {
        "elk.algorithm": "layered",
        "elk.direction": "DOWN",
        "elk.separateConnectedComponents": "false",
        "elk.partitioning.activate": "true",
        "elk.layered.crossingMinimization.strategy": "INTERACTIVE",
        "elk.layered.nodePlacement.strategy": "INTERACTIVE",
        "elk.spacing.nodeNode": String(ITEM_SPACING_REM * rem),
        "elk.layered.spacing.nodeNodeBetweenLayers": String(rowSpacing(rem, mostLines(linksIn(board, frames, frame, links)))),
        "elk.padding": `[top=${pad.top * rem},left=${pad.left * rem},bottom=${pad.bottom * rem},right=${pad.right * rem}]`,
      },
      children: members.map((m) => {
        const cell = grid[m.key]!;
        const row = rows.indexOf(cell.row);
        const size = itemSize(m.key, m.kind);
        return {
          id: m.key,
          ...size,
          x: columnLeft[cell.column]! + (widthOf.get(cell.column)! - size.width) / 2,
          y: row * 100_000,
          layoutOptions: { "elk.partitioning.partition": String(row) },
        };
      }),
    };
    const out = members.length > 0 ? await elk.layout(graph) : { width: 0, height: 0, children: [] };
    const placed: Coords = {};
    for (const c of out.children ?? []) placed[c.id] = { x: c.x ?? 0, y: c.y ?? 0, width: c.width ?? 0, height: c.height ?? 0 };
    inside.set(frame, placed);
    if (!top) {
      // An empty frame still needs room to be seen and to drop things into.
      const min = ITEM_REM.area;
      sizeOf.set(frame, { width: Math.max(out.width ?? 0, min.width * rem), height: Math.max(out.height ?? 0, min.height * rem) });
    }
  };

  // The innermost frames first (frames are listed parents first), then the top.
  for (const f of [...frameKeys].reverse()) await layOut(f);
  await layOut(null);

  // Absolute coordinates, from the top down.
  const coords: Coords = {};
  const place = (frame: Key | null, dx: number, dy: number) => {
    for (const [key, b] of Object.entries(inside.get(frame) ?? {})) {
      coords[key] = { ...b, x: b.x + dx, y: b.y + dy };
      if (inside.has(key)) place(key, b.x + dx, b.y + dy);
    }
  };
  place(null, 0, 0);
  return coords;
}
