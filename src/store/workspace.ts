// The workspace: the facts (the drawnw file) and its views, with one undo history.
// Facts change through DocOps; a step may change the facts and any views together.
import { temporal } from "zundo";
import { create } from "zustand";
import type { View } from "@/shared/view";
import { applyOps, type DocOp } from "@/model/docop";
import { emptyDocument } from "@/model/draft";
import { jsonEqual } from "@/model/equal";

/** The drawnw file as loaded, to write it back unchanged. */
export interface Source {
  /** File name, as loaded. */
  name: string;
  text: string;
  value: unknown;
  hasComments: boolean;
}

/** The name of a new drawnw file. */
export const NEW_FILE_NAME = "network.drawnw.yaml";

export interface WorkspaceState {
  facts: unknown;
  views: View[];
  source: Source | null;
  /**
   * The drawnw file's name, to write it under (and to name the view files and their `source`):
   * as opened, or as changed. Not in the history, like `source`.
   */
  fileName: string;
  /** Facts, views and name as last opened or saved, to warn before leaving with changes. */
  saved: { facts: unknown; views: View[]; fileName: string };

  /** One step: the facts changed by `ops`, the views by `views` (given all views, returns them all). */
  change(ops: readonly DocOp[], views?: (views: View[]) => View[]): void;
  /** Starts over from opened files (or a new document when `source` is null). History is cleared. */
  reset(facts: unknown, source: Source | null, views: View[]): void;
  setFileName(name: string): void;
  markSaved(): void;
}

export const useWorkspace = create<WorkspaceState>()(
  temporal(
    (set) => ({
      facts: emptyDocument(),
      views: [],
      source: null,
      fileName: NEW_FILE_NAME,
      saved: { facts: emptyDocument(), views: [], fileName: NEW_FILE_NAME },

      change(ops, views) {
        set((s) => ({
          facts: ops.length > 0 ? applyOps(s.facts, ops) : s.facts,
          views: views ? views(s.views) : s.views,
        }));
      },
      reset(facts, source, views) {
        const fileName = source?.name ?? NEW_FILE_NAME;
        set({ facts, source, views, fileName, saved: { facts, views, fileName } });
        useWorkspace.temporal.getState().clear();
      },
      setFileName(fileName) {
        set({ fileName });
      },
      markSaved() {
        set((s) => ({ saved: { facts: s.facts, views: s.views, fileName: s.fileName } }));
      },
    }),
    {
      // Only facts and views are history; `source` and `saved` belong to the files.
      partialize: (s) => ({ facts: s.facts, views: s.views }),
      equality: (a, b) => a.facts === b.facts && a.views === b.views,
    },
  ),
);

/** Views that differ between two lists of views (by id): changed, added or removed. */
export function changedViews(before: readonly View[], after: readonly View[]): string[] {
  const was = new Map(before.map((v) => [v.id, v]));
  const now = new Map(after.map((v) => [v.id, v]));
  const ids = [...new Set([...before.map((v) => v.id), ...after.map((v) => v.id)])];
  return ids.filter((id) => was.get(id) !== now.get(id));
}

/** Undoes one step. Returns the views it changed (to show one of them). */
export function undoStep(): string[] {
  const before = useWorkspace.getState().views;
  useWorkspace.temporal.getState().undo();
  return changedViews(before, useWorkspace.getState().views);
}

/** Redoes one step. Returns the views it changed. */
export function redoStep(): string[] {
  const before = useWorkspace.getState().views;
  useWorkspace.temporal.getState().redo();
  return changedViews(before, useWorkspace.getState().views);
}

/** True when the facts equal what was loaded (undo back to it included). Views are not facts. */
export function factsUnchanged(s: Pick<WorkspaceState, "facts" | "source">): boolean {
  return s.source !== null && jsonEqual(s.facts, s.source.value);
}

/** True when there are changes not opened from or written to a file. */
export function isDirty(s: Pick<WorkspaceState, "facts" | "views" | "fileName" | "saved">): boolean {
  return !jsonEqual(s.facts, s.saved.facts) || !jsonEqual(s.views, s.saved.views) || s.fileName !== s.saved.fileName;
}
