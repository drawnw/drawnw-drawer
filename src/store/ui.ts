// View state: not part of the document, not in the undo history.
import { create } from "zustand";
import type { LinkType } from "@/model/ops";

export type Mode = "edit" | "view";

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

  setMode(mode: Mode): void;
  select(key: string | null): void;
  setLinkType(type: LinkType): void;
  toggleSegment(id: string): void;
  setNotice(notice: string | null): void;
}

export const useUiStore = create<UiState>()((set) => ({
  mode: "edit",
  selected: null,
  linkType: "cable",
  visibleSegments: [],
  notice: null,

  setMode: (mode) => set({ mode }),
  select: (selected) => set({ selected }),
  setLinkType: (linkType) => set({ linkType }),
  toggleSegment: (id) =>
    set((s) => ({
      visibleSegments: s.visibleSegments.includes(id)
        ? s.visibleSegments.filter((x) => x !== id)
        : [...s.visibleSegments, id],
    })),
  setNotice: (notice) => set({ notice }),
}));
