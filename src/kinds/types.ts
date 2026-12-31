// What a kind of diagram provides (spec layout/spec.md §4): what the frames are, which
// frame each element is in, and what is drawn. Rows, columns and coordinates are not its concern.
import type { Board } from "@/shared/board";
import type { Graph } from "@/shared/drawing";
import type { Addressing } from "@/shared/taps";

/** The "?" / "×" placed in a view from the parts list and not connected yet. */
export interface Loose {
  /** `loose:<unknown|none>:<n>`. */
  keys: readonly string[];
  /** The area (id) each was put in; none at the top. */
  areas: Readonly<Record<string, string>>;
}

export interface Kind {
  /**
   * What is drawn from `facts` (all of it: picking by `show` comes after). `addressing`: what
   * drawnw-core read from the addresses in `facts` (memberships, the lines of kind bus), found
   * beforehand so that the kinds stay synchronous.
   */
  graph(facts: unknown, loose: Loose, addressing: Addressing): Graph;
  /** The frames, and every element that takes a cell, in the spec's element order (P-4). */
  board(graph: Graph): Board;
}
