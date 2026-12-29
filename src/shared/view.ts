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

/** A view's file as read or last written: its text (comments kept) and the value read from it. */
export interface ViewFile {
  text: string;
  value: unknown;
}

export interface View {
  /** Tells views apart in the drawer (not saved). */
  id: string;
  /**
   * The file the view was read from or last written to; none for a view not written yet. The
   * fields below are the view as it is: what differs from the file is written to it as DocOps
   * (view/ops.ts) by drawnw-core, which keeps its comments.
   */
  file?: ViewFile;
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
