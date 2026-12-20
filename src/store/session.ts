// What the screen holds about the views, not saved and not in the history:
// the view shown, and in each view the "?" / "×" placed from the parts list and not connected yet.
import { create } from "zustand";
import type { Key } from "@/shared/board";
import type { Cell } from "@/shared/grid";

export type LooseKind = "unknown" | "none";

/** A view's "?" / "×" not connected yet. */
export interface LooseInView {
  /** `loose:<unknown|none>:<n>`. */
  keys: Key[];
  /** The area (id) each was put in; none at the top. */
  areas: Record<Key, string>;
  /** Where each is in its frame. */
  cells: Record<Key, Cell>;
}

export interface SessionState {
  /** The view shown (its id), or null before any view is open. */
  activeView: string | null;
  loose: Record<string, LooseInView>;

  setActiveView(id: string | null): void;
  /** Adds a "?" / "×" to a view; returns its key. */
  addLoose(view: string, kind: LooseKind, area?: string, cell?: Cell): Key;
  /** Puts a view's loose one in an area (none: the top) and a cell. */
  placeLoose(view: string, key: Key, area: string | undefined, cell: Cell | undefined): void;
  removeLoose(view: string, keys: readonly Key[]): void;
  /** Forgets a view (deleted, or the workspace started over). */
  forgetView(view: string): void;
  clear(): void;
}

const EMPTY: LooseInView = { keys: [], areas: {}, cells: {} };
let looseCount = 0;

const without = <T>(r: Record<string, T>, keys: readonly string[]) => Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k)));

export const useSession = create<SessionState>()((set) => ({
  activeView: null,
  loose: {},

  setActiveView: (activeView) => set({ activeView }),
  addLoose(view, kind, area, cell) {
    const key = `loose:${kind}:${++looseCount}`;
    set((s) => {
      const l = s.loose[view] ?? EMPTY;
      return {
        loose: {
          ...s.loose,
          [view]: {
            keys: [...l.keys, key],
            areas: area !== undefined ? { ...l.areas, [key]: area } : l.areas,
            cells: cell !== undefined ? { ...l.cells, [key]: cell } : l.cells,
          },
        },
      };
    });
    return key;
  },
  placeLoose: (view, key, area, cell) =>
    set((s) => {
      const l = s.loose[view] ?? EMPTY;
      if (!l.keys.includes(key)) return s;
      return {
        loose: {
          ...s.loose,
          [view]: {
            keys: l.keys,
            areas: area !== undefined ? { ...without(l.areas, [key]), [key]: area } : without(l.areas, [key]),
            cells: cell !== undefined ? { ...l.cells, [key]: cell } : without(l.cells, [key]),
          },
        },
      };
    }),
  removeLoose: (view, keys) =>
    set((s) => {
      const l = s.loose[view];
      if (!l) return s;
      return { loose: { ...s.loose, [view]: { keys: l.keys.filter((k) => !keys.includes(k)), areas: without(l.areas, keys), cells: without(l.cells, keys) } } };
    }),
  forgetView: (view) => set((s) => ({ loose: without(s.loose, [view]), activeView: s.activeView === view ? null : s.activeView })),
  clear: () => set({ activeView: null, loose: {} }),
}));

/** A view's loose "?" / "×" (none if it has none). */
export function looseOf(s: Pick<SessionState, "loose">, view: string): LooseInView {
  return s.loose[view] ?? EMPTY;
}
