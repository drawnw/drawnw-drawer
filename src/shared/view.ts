// A view: one drawnw-layout file (spec layout/reference.md), as the drawer holds it. Types only.
import type { Key } from "./board";
import type { Cell } from "./grid";

export type LinkType = "cable" | "wireless" | "carrier";

/** Conditions to pick elements by (spec filter): any one matches. */
export interface Filter {
  roles?: string[];
  areas?: string[];
  devices?: string[];
  clouds?: string[];
}

/** What to draw (spec show). */
export interface Show {
  include?: Filter;
  exclude?: Filter;
  segments?: string[];
  links?: LinkType[];
}

export interface View {
  /** Tells views apart in the drawer (not saved). */
  id: string;
  drawnwLayout: string;
  source: string;
  kind: string;
  title: string;
  show: Show;
  /**
   * The cell of each element, by its key, in the order written. Cells of elements
   * not drawn are kept (spec §5).
   */
  cells: { key: Key; cell: Cell }[];
}
