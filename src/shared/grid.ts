// Rows and columns, sizes and coordinates, passed between placement/, layout/ and diagram/
//. Types only.
import type { Key } from "./board";

/** A cell of a frame: row 0 is the top, column 0 the left (spec §3). */
export interface Cell {
  row: number;
  column: number;
}

/** The cell of each element, in the frame it is in. */
export type Grid = Record<Key, Cell>;

export interface Size {
  width: number;
  height: number;
}

/** A box in absolute coordinates (px). */
export interface Box extends Size {
  x: number;
  y: number;
}

/** The size of each element (measured devices; frames are sized by what they hold). */
export type Sizes = Record<Key, Size>;

/** Where each element and frame is drawn, in absolute coordinates. */
export type Coords = Record<Key, Box>;
