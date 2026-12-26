// What arranging a frame needs from the board: its members, the member a nested item is in, and
// sizes in rem. Shared by layout/arrange.ts and layout/coords.ts.
import type { ElkNode } from "elkjs/lib/elk-api";
import type { Board, BoardItem, Key } from "@/shared/board";

/** ELK, or a stand-in: the layout runs in a worker in the app, directly in tests. */
export interface Elk {
  layout(graph: ElkNode): Promise<ElkNode>;
}

/** Sizes in rem: they follow the text size the browser is set to. */
export const ITEM_REM: Record<BoardItem["kind"], { width: number; height: number }> = {
  area: { width: 12.5, height: 8.75 },
  device: { width: 6, height: 5.25 },
  cloud: { width: 7.5, height: 4 },
  segment: { width: 6, height: 2 },
  unknown: { width: 2.5, height: 2.5 },
  none: { width: 2.5, height: 2.5 },
  missing: { width: 2.5, height: 2.5 },
};

/** Room in an area frame for its name above and its edges (rem). */
export const FRAME_PADDING_REM = { top: 3.75, left: 1.5, bottom: 2, right: 1.5 };
/** Space between two items side by side (rem). */
export const ITEM_SPACING_REM = 4;
/** Space between rows, and between the rows of lines' horizontal parts (rem; edges.tsx spreads them this far apart). */
export const ROW_SPACING_REM = 3.5;
export const LANE_REM = 0.75;

export interface Frames {
  /** The items drawn in a frame (null: the top), in the spec's element order. */
  members(frame: Key | null): BoardItem[];
  /** The member of `frame` that `key` is, or is in; undefined if it is not in `frame`. */
  memberOf(frame: Key | null, key: Key): Key | undefined;
}

export function framesOf(board: Board, drawn: ReadonlySet<Key>): Frames {
  const frameOf = new Map<Key, Key | null>(board.items.map((i) => [i.key, i.frame]));
  return {
    members: (frame) => board.items.filter((i) => i.frame === frame && drawn.has(i.key)),
    memberOf(frame, key) {
      let cur: Key = key;
      for (let guard = 0; guard <= board.items.length; guard++) {
        const up = frameOf.get(cur);
        if (up === undefined) return undefined;
        if (up === frame) return drawn.has(cur) ? cur : undefined;
        if (up === null) return undefined;
        cur = up;
      }
      return undefined;
    },
  };
}

/**
 * The links of a frame, between its members (a link to something nested goes to the member it is
 * in), each once and in the order written. Links between two things in the same member are left out.
 */
export function linksIn(board: Board, frames: Frames, frame: Key | null, links: ReadonlySet<Key>): [Key, Key][] {
  const out: [Key, Key][] = [];
  const seen = new Set<string>();
  for (const l of board.links) {
    if (!links.has(l.key)) continue;
    const a = frames.memberOf(frame, l.source);
    const b = frames.memberOf(frame, l.target);
    if (a === undefined || b === undefined || a === b) continue;
    const id = a < b ? `${a}\n${b}` : `${b}\n${a}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push([a, b]);
  }
  return out;
}

/** Space between rows of a frame where at most `lines` lines leave one member: a lane each. */
export function rowSpacing(rem: number, lines: number): number {
  return Math.max(ROW_SPACING_REM, (Math.min(lines, 16) + 1) * LANE_REM) * rem;
}

/** The most lines leaving one member. */
export function mostLines(pairs: readonly [Key, Key][]): number {
  const count = new Map<Key, number>();
  for (const [a, b] of pairs) {
    count.set(a, (count.get(a) ?? 0) + 1);
    count.set(b, (count.get(b) ?? 0) + 1);
  }
  return Math.max(0, ...count.values());
}
