// What a kind of diagram (kinds/) gives to placement/ and layout/: the frames, and the elements
// that take a cell in them. Types only.

/** Key of an element of the diagram: `area:hq`, `device:r1`, `unknown:r1/ge0`… */
export type Key = string;

/** A frame: an area drawn as a frame. A frame also takes a cell in the frame it is in. */
export interface BoardFrame {
  key: Key;
  /** The frame it is in; null at the top. */
  parent: Key | null;
}

/** What an item is, for picking what to draw (spec §2). */
export type ItemKind = "area" | "device" | "cloud" | "segment" | "unknown" | "none" | "missing";

/** An element that takes a cell: an area frame, a device, a cloud, a segment (a bus), a "?" or "×". */
export interface BoardItem {
  key: Key;
  kind: ItemKind;
  /** Its id in the facts, if it has one. */
  id?: string;
  /** A device's role. */
  role?: string;
  /** The frame it is in; null at the top. */
  frame: Key | null;
  /**
   * A device's area where areas are not frames (kind bus): for picking it by area (spec filter).
   * Where areas are frames, its frame is its area.
   */
  area?: Key;
  /**
   * Items it is stretched across, in its frame (kind bus: the devices joined to a bus). Its own
   * size is that of its head (its name); the rest of it covers its cell and the cells of these.
   * It does not widen its column.
   */
  span?: Key[];
  /**
   * For a "?" or "×" (and the missing end of a link): the device at the other end of its link
   * (spec P-6), if there is one.
   */
  anchor?: Key;
  /** A "?" or "×" placed from the parts list and not connected yet (not saved). */
  loose?: boolean;
}

/** An area where areas are not frames (kind bus), for picking devices by area. */
export interface BoardArea {
  key: Key;
  id?: string;
  /** The area it is in; null at the top. */
  parent: Key | null;
}

/** A link between two items. */
export interface BoardLink {
  /** `link:<i>`. */
  key: Key;
  type?: string;
  source: Key;
  target: Key;
}

export interface Board {
  /** Frames, parents before their children. */
  frames: BoardFrame[];
  /** Every element that takes a cell, in the spec's element order (P-4): areas, devices, clouds, "?" / "×". */
  items: BoardItem[];
  /** Links between items: for picking what to draw (spec S-4), and for frames arranged automatically (P-3). */
  links: BoardLink[];
  /** How far each item is from the outside world (clouds are 0): the nearer end of a link goes up. */
  depth: Record<Key, number>;
  /**
   * Which rules pick what is drawn (spec §2, §4): those of kind diagram if left out, or those of
   * kind bus (B-1 to B-4).
   */
  picking?: "bus";
  /** Kind bus: the areas, as they are not frames (parents first). */
  areas?: BoardArea[];
}
