// Screen state: not part of the files, not in the undo history. The view shown and the loose
// "?" / "×" are in store/session.
import { create } from "zustand";
import type { LinkType } from "@/shared/view";

export type Mode = "edit" | "view";
export type SidePanel = "properties" | "show" | "circuits" | "segments";
export type CenterView = "diagram" | "yaml";

export interface UiState {
  mode: Mode;
  /** Key of the selected element, or null for the network itself. */
  selected: string | null;
  /** Type of the next link drawn. */
  linkType: LinkType;
  /** A message for the user (e.g. a file that could not be read). */
  notice: string | null;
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
  setNotice(notice: string | null): void;
  requestFit(): void;
  setPanel(panel: SidePanel): void;
  setProblemsOpen(open: boolean): void;
  setView(view: CenterView): void;
}

export const useUiStore = create<UiState>()((set) => ({
  mode: "edit",
  selected: null,
  linkType: "cable",
  notice: null,
  fitRequest: 0,
  panel: "properties",
  problemsOpen: false,
  view: "diagram",

  setMode: (mode) => set({ mode }),
  // Selecting an element shows its properties.
  select: (selected) => set(selected === null ? { selected } : { selected, panel: "properties" }),
  setLinkType: (linkType) => set({ linkType }),
  setNotice: (notice) => set({ notice }),
  requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
  setPanel: (panel) => set({ panel }),
  setProblemsOpen: (problemsOpen) => set({ problemsOpen }),
  setView: (view) => set({ view }),
}));
