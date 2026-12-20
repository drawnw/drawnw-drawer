// View state: not part of the document, not in the undo history.
import { create } from "zustand";
import type { NodeHint } from "@/layout/hints";
import type { Placeholder } from "@/model/keys";
import type { LinkType } from "@/model/ops";

export type Mode = "edit" | "view";
export type SidePanel = "properties" | "circuits" | "segments";
export type CenterView = "diagram" | "yaml";

export interface UiState {
  mode: Mode;
  /** Key of the selected element, or null for the network itself. */
  selected: string | null;
  /** Type of the next link drawn. */
  linkType: LinkType;
  /** Segment ids whose regions are shown. */
  visibleSegments: string[];
  /** A message for the user (e.g. a file that could not be read). */
  notice: string | null;
  /**
   * "?" and "×" placed from the parts list but not connected yet: shown, never saved.
   * Keys are `loose:<unknown|none>:<n>`.
   */
  loosePlaceholders: string[];
  /** The area (id) each of them is in, like a device; none at the top. */
  looseAreas: Record<string, string>;
  /** Their order / layer hints, kept here as they are not saved. */
  looseHints: Record<string, NodeHint>;
  /** Bumped to fit the whole diagram in view once it is laid out (e.g. after opening a file). */
  fitRequest: number;
  /** Tab of the right-hand panel. */
  panel: SidePanel;
  /** Whether the problems list is open. */
  problemsOpen: boolean;
  /** The diagram or the YAML tab. */
  view: CenterView;

  setMode(mode: Mode): void;
  select(key: string | null): void;
  setLinkType(type: LinkType): void;
  toggleSegment(id: string): void;
  setNotice(notice: string | null): void;
  addLoose(kind: Placeholder): string;
  removeLoose(keys: string[]): void;
  /** Puts a loose one in an area (or at the top, with `area` undefined). */
  setLooseArea(key: string, area: string | undefined): void;
  setLooseHints(hints: Record<string, NodeHint>): void;
  requestFit(): void;
  setPanel(panel: SidePanel): void;
  setProblemsOpen(open: boolean): void;
  setView(view: CenterView): void;
}

let looseCount = 0;

export const useUiStore = create<UiState>()((set) => ({
  mode: "edit",
  selected: null,
  linkType: "cable",
  visibleSegments: [],
  notice: null,
  loosePlaceholders: [],
  looseAreas: {},
  looseHints: {},
  fitRequest: 0,
  panel: "properties",
  problemsOpen: false,
  view: "diagram",

  setMode: (mode) => set({ mode }),
  // Selecting an element shows its properties.
  select: (selected) => set(selected === null ? { selected } : { selected, panel: "properties" }),
  setLinkType: (linkType) => set({ linkType }),
  toggleSegment: (id) =>
    set((s) => ({
      visibleSegments: s.visibleSegments.includes(id)
        ? s.visibleSegments.filter((x) => x !== id)
        : [...s.visibleSegments, id],
    })),
  setNotice: (notice) => set({ notice }),
  addLoose(kind) {
    const key = `loose:${kind}:${++looseCount}`;
    set((s) => ({ loosePlaceholders: [...s.loosePlaceholders, key] }));
    return key;
  },
  removeLoose: (keys) =>
    set((s) => {
      const keep = <T>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k)));
      return {
        loosePlaceholders: s.loosePlaceholders.filter((k) => !keys.includes(k)),
        looseAreas: keep(s.looseAreas),
        looseHints: keep(s.looseHints),
      };
    }),
  setLooseArea: (key, area) =>
    set((s) => {
      const rest = Object.fromEntries(Object.entries(s.looseAreas).filter(([k]) => k !== key));
      return { looseAreas: area === undefined ? rest : { ...rest, [key]: area } };
    }),
  setLooseHints: (looseHints) => set({ looseHints }),
  requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
  setPanel: (panel) => set({ panel }),
  setProblemsOpen: (problemsOpen) => set({ problemsOpen }),
  setView: (view) => set({ view }),
}));
