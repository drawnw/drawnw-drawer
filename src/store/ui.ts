// View state: not part of the document, not in the undo history.
import { create } from "zustand";
import type { EndpointInput, LinkType } from "@/model/ops";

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
  /** "?" placed from the parts list but not connected yet: shown, never saved. */
  looseUnknowns: string[];
  /** A link waiting for interface names. */
  pendingLink: PendingLink | null;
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
  addLooseUnknown(): string;
  removeLooseUnknowns(keys: string[]): void;
  setPendingLink(pending: PendingLink | null): void;
  requestFit(): void;
  setPanel(panel: SidePanel): void;
  setProblemsOpen(open: boolean): void;
  setView(view: CenterView): void;
}

/** One end of a link being drawn. Device ends get their interface name in the dialog. */
export type PendingEnd = { device: string; known: string[] } | Exclude<EndpointInput, { device: string }>;

export interface PendingLink {
  /** Two ends for a new link; one for a reconnection. */
  ends: PendingEnd[];
  /** Set when an existing link's end is being replaced (a "?" dragged onto a device). */
  reconnect?: { link: number; end: 0 | 1 };
  /** Loose "?" used by this link; removed once it is made. */
  consumes: string[];
}

let looseCount = 0;

export const useUiStore = create<UiState>()((set) => ({
  mode: "edit",
  selected: null,
  linkType: "cable",
  visibleSegments: [],
  notice: null,
  looseUnknowns: [],
  pendingLink: null,
  fitRequest: 0,
  panel: "properties",
  problemsOpen: false,
  view: "diagram",

  setMode: (mode) => set(mode === "view" ? { mode, pendingLink: null } : { mode }),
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
  addLooseUnknown() {
    const key = `loose:${++looseCount}`;
    set((s) => ({ looseUnknowns: [...s.looseUnknowns, key] }));
    return key;
  },
  removeLooseUnknowns: (keys) => set((s) => ({ looseUnknowns: s.looseUnknowns.filter((k) => !keys.includes(k)) })),
  setPendingLink: (pendingLink) => set({ pendingLink }),
  requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
  setPanel: (panel) => set({ panel }),
  setProblemsOpen: (problemsOpen) => set({ problemsOpen }),
  setView: (view) => set({ view }),
}));
