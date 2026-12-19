// View state: not part of the document, not in the undo history.
import { create } from "zustand";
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
  removeLoose: (keys) => set((s) => ({ loosePlaceholders: s.loosePlaceholders.filter((k) => !keys.includes(k)) })),
  requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
  setPanel: (panel) => set({ panel }),
  setProblemsOpen: (problemsOpen) => set({ problemsOpen }),
  setView: (view) => set({ view }),
}));
