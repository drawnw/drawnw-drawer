// What usecase/scene/ gives for drawing a view. Types only.
import type { Board, Key } from "./board";
import type { Graph, Side } from "./drawing";
import type { Coords, Grid } from "./grid";

/** A view, up to its rows and columns: what is drawn, where, and the side of each port. */
export interface Plan {
  /** The view's id. */
  view: string;
  /** Everything the kind draws (before `show`). */
  graph: Graph;
  board: Board;
  /** Items and links drawn (spec §2). */
  items: Set<Key>;
  links: Set<Key>;
  /** The cell of every item drawn, frames arranged automatically included. */
  grid: Grid;
  /** Frames arranged automatically (spec P-3); null is the top. */
  auto: (Key | null)[];
  /** The side each port will be on, by `<node key>#<interface>`: devices are measured with their port names there. */
  sides: Record<string, Side>;
}

/** A view drawn: its plan and the coordinates of everything drawn. */
export interface Scene extends Plan {
  coords: Coords;
  /** How far apart lines sharing a stretch pass (rows are spaced for them), in px. */
  lanePx: number;
}
