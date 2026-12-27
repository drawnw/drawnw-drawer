// The workspace: the facts (the drawnw file) and its views, with one undo history.
// The drawnw file's text is the source of truth: DocOps are applied to it by drawnw-core,
// which keeps its comments (usecase/command/commit.ts); `facts` is the value read from it.
// A step may change the facts and any views together.
import { temporal } from "zundo";
import { create } from "zustand";
import type { View } from "@/shared/view";
import { emptyDocument, emptyText } from "@/model/draft";
import { jsonEqual } from "@/model/equal";

/** Where the drawnw file was opened from. */
export interface Source {
  /** File name, as opened. */
  name: string;
}

/** The drawnw file: its text, and the value drawnw-core read from it. */
export interface Facts {
  text: string;
  value: unknown;
}

/** Steps kept for undo. */
export const UNDO_LIMIT = 100;

export interface WorkspaceState {
  /** The drawnw file's text, written as it is. */
  text: string;
  /** The value of `text` (drawnw-core's reading of it): what is drawn and edited. */
  facts: unknown;
  views: View[];
  source: Source | null;
  /** The text and views as last opened or saved, to warn before leaving with changes. */
  saved: { text: string; views: View[] };

  /** One step: the facts (text and value, when they change) and the views (given all views, returns them all). */
  update(facts: Facts | null, views?: (views: View[]) => View[]): void;
  /** Starts over from opened files (or a new document when `source` is null). History is cleared. */
  reset(facts: Facts, source: Source | null, views: View[]): void;
  markSaved(): void;
}

export const useWorkspace = create<WorkspaceState>()(
  temporal(
    (set) => ({
      text: emptyText(),
      facts: emptyDocument(),
      views: [],
      source: null,
      saved: { text: emptyText(), views: [] },

      update(facts, views) {
        set((s) => ({
          ...(facts ? { text: facts.text, facts: facts.value } : {}),
          views: views ? views(s.views) : s.views,
        }));
      },
      reset(facts, source, views) {
        set({ text: facts.text, facts: facts.value, source, views, saved: { text: facts.text, views } });
        useWorkspace.temporal.getState().clear();
      },
      markSaved() {
        set((s) => ({ saved: { text: s.text, views: s.views } }));
      },
    }),
    {
      // Only the facts and views are history (the text with its value: undo needs no reading);
      // `source` and `saved` belong to the files.
      partialize: (s) => ({ text: s.text, facts: s.facts, views: s.views }),
      equality: (a, b) => a.text === b.text && a.views === b.views,
      limit: UNDO_LIMIT,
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

/** True when there are changes not opened from or written to a file. */
export function isDirty(s: Pick<WorkspaceState, "text" | "views" | "saved">): boolean {
  return s.text !== s.saved.text || !jsonEqual(s.views, s.saved.views);
}
