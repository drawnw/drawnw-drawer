// Order and layer hints kept in <name>.drawnw-layout.json. No coordinates.

export interface NodeHint {
  order?: number;
  layer?: number;
}

export interface LayoutHints {
  /** Order of the area frames among those in the same frame (or at the top), by area id. */
  areas: string[];
  /** Hints per element key. */
  nodes: Record<string, NodeHint>;
}

export function emptyHints(): LayoutHints {
  return { areas: [], nodes: {} };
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
  if (kind === "area") {
    if (!hints.areas.includes(oldId)) return hints;
    const areas = unique ? hints.areas.map((s) => (s === oldId ? newId : s)) : hints.areas.filter((s) => s !== oldId);
    return { ...hints, areas };
  }
  const oldKey = `${kind}:${oldId}`;
  const hint = hints.nodes[oldKey];
  if (hint === undefined) return hints;
  const nodes = { ...hints.nodes };
  delete nodes[oldKey];
  return { ...hints, nodes: unique ? { ...nodes, [`${kind}:${newId}`]: hint } : nodes };
}
