// Order and layer hints kept in <name>.drawnw-layout.json. No coordinates.

export interface NodeHint {
  order?: number;
  layer?: number;
}

export interface LayoutHints {
  /** Order of the site frames, by site id. */
  sites: string[];
  /** Hints per element key. */
  nodes: Record<string, NodeHint>;
}

export function emptyHints(): LayoutHints {
  return { sites: [], nodes: {} };
}

/**
 * The hints after an element's id changes from `oldId` to `newId` (sites, devices, clouds): hints
 * are kept by id, so they move to the new id. `unique` tells whether the new id names only this
 * element; if not, its key becomes an index key and its hints are dropped, so they
 * are not inherited by whatever takes the old id later.
 */
export function renameHints(
  hints: LayoutHints,
  kind: "site" | "device" | "cloud",
  oldId: string,
  newId: string,
  unique: boolean,
): LayoutHints {
  if (oldId === newId) return hints;
  if (kind === "site") {
    if (!hints.sites.includes(oldId)) return hints;
    const sites = unique ? hints.sites.map((s) => (s === oldId ? newId : s)) : hints.sites.filter((s) => s !== oldId);
    return { ...hints, sites };
  }
  const oldKey = `${kind}:${oldId}`;
  const hint = hints.nodes[oldKey];
  if (hint === undefined) return hints;
  const nodes = { ...hints.nodes };
  delete nodes[oldKey];
  return { ...hints, nodes: unique ? { ...nodes, [`${kind}:${newId}`]: hint } : nodes };
}
