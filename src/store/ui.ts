// Screen state: not part of the files, not in the undo history. The view shown and the loose
// "?" / "×" are in store/session.
import { create } from "zustand";

export type Mode = "edit" | "view";
export type SidePanel = "properties" | "circuits" | "segments";
/** The tabs of the centre: the views of each kind (diagrams, bus views), or the YAML. */
export type CenterView = "diagram" | "bus" | "yaml";

/**
 * A line drawn from a device to a bus (kind bus), waiting for the interface to put in the segment
 * and its address there.
 */
export interface Tapping {
  device: string;
  segment: string;
  /** The device's interfaces not drawn to the bus yet, with their addresses (`inNetwork`: the one in the segment's networks). */
  interfaces: { id: string; ipv4?: string; ipv6?: string; inNetwork?: string }[];
  /** A new interface id to offer. */
  fresh: string;
  /** The segment's networks: an address in one of them draws the line. */
  networks: { ipv4?: string; ipv6?: string };
}

export interface UiState {
  mode: Mode;
  /** Key of the selected element, or null for the network itself. */
  selected: string | null;
  /** A message for the user (e.g. a file that could not be read). */
  notice: string | null;
  /** Bumped to fit the whole diagram in view once it is laid out (e.g. after opening a file). */
  fitRequest: number;
  /** Tab of the right-hand panel. */
  panel: SidePanel;
  /** Whether the problems list is open. */
  problemsOpen: boolean;
  /** The tab shown: the diagrams, the bus views or the YAML. */
  view: CenterView;
  /** A line to a bus waiting for its interface. */
  tapping: Tapping | null;

  setMode(mode: Mode): void;
  select(key: string | null): void;
  setNotice(notice: string | null): void;
  requestFit(): void;
  setPanel(panel: SidePanel): void;
  setProblemsOpen(open: boolean): void;
  setView(view: CenterView): void;
  setTapping(tapping: Tapping | null): void;
}

export const useUiStore = create<UiState>()((set) => ({
  mode: "edit",
  selected: null,
  notice: null,
  fitRequest: 0,
  panel: "properties",
  problemsOpen: false,
  view: "diagram",
  tapping: null,

  setMode: (mode) => set({ mode }),
  // Selecting an element shows its properties.
  select: (selected) => set(selected === null ? { selected } : { selected, panel: "properties" }),
  setNotice: (notice) => set({ notice }),
  requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
  setPanel: (panel) => set({ panel }),
  setProblemsOpen: (problemsOpen) => set({ problemsOpen }),
  setView: (view) => set({ view }),
  setTapping: (tapping) => set({ tapping }),
}));
