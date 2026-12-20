// Order and layer hints kept in <name>.drawnw-layout.json. No coordinates.

export interface NodeHint {
  order?: number;
  layer?: number;
}

export interface LayoutHints {
  /**
   * Order of the area frames among those in the same frame (or at the top), by area id: from
   * layout files of before frames had rows. A frame with a hint in `nodes` follows that instead.
   */
  areas: string[];
  /** Hints per element key: devices, clouds and area frames. */
  nodes: Record<string, NodeHint>;
}

export function emptyHints(): LayoutHints {
  return { areas: [], nodes: {} };
}

/** Keys of the "?" / "×" placed from the parts list and not connected yet (graph.ts `looseKind`). */
const isLooseKey = (key: string) => key.startsWith("loose:");

/**
 * Splits hints into those of the document (kept in the layout file and the history) and those of
 * the loose "?" / "×", which are never saved.
 */
export function splitLooseHints(hints: LayoutHints): { document: LayoutHints; loose: Record<string, NodeHint> } {
  const entries = Object.entries(hints.nodes);
  return {
    document: { ...hints, nodes: Object.fromEntries(entries.filter(([k]) => !isLooseKey(k))) },
    loose: Object.fromEntries(entries.filter(([k]) => isLooseKey(k))),
  };
}

/** The document's hints with those of the loose "?" / "×": what the layout uses. */
export function withLooseHints(hints: LayoutHints, loose: Readonly<Record<string, NodeHint>>): LayoutHints {
  return Object.keys(loose).length === 0 ? hints : { ...hints, nodes: { ...hints.nodes, ...loose } };
}

/**
 * The hints after an element's id changes from `oldId` to `newId` (areas, devices, clouds): hints
 * are kept by id, so they move to the new id. `unique` tells whether the new id names only this
 * element; if not, its key becomes an index key and its hints are dropped, so they
 * are not inherited by whatever takes the old id later.
 */
export function renameHints(
  hints: LayoutHints,
  kind: "area" | "device" | "cloud",
  oldId: string,
  newId: string,
  unique: boolean,
): LayoutHints {
  if (oldId === newId) return hints;
  if (kind === "area" && hints.areas.includes(oldId)) {
    const areas = unique ? hints.areas.map((s) => (s === oldId ? newId : s)) : hints.areas.filter((s) => s !== oldId);
    hints = { ...hints, areas };
  }
  // Areas have row hints by key too, like devices and clouds.
  const oldKey = `${kind}:${oldId}`;
  const hint = hints.nodes[oldKey];
  if (hint === undefined) return hints;
  const nodes = { ...hints.nodes };
  delete nodes[oldKey];
  return { ...hints, nodes: unique ? { ...nodes, [`${kind}:${newId}`]: hint } : nodes };
}
