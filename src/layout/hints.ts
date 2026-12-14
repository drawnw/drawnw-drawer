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
