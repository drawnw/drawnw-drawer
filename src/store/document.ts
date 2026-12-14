// The document store: drawnw content and layout hints, with undo / redo.
// Everything that changes the content goes through `apply` (DocOps).
import { temporal } from "zundo";
import { create } from "zustand";
import { emptyHints, type LayoutHints } from "@/layout/hints";
import { applyOps, type DocOp } from "@/model/docop";
import { emptyDocument } from "@/model/draft";
import { jsonEqual } from "@/model/equal";

/** What was loaded, to write it back unchanged. */
export interface Source {
  /** File name without extension, used for the downloads. */
  name: string;
  text: string;
  value: unknown;
  hasComments: boolean;
}

export interface DocumentState {
  document: unknown;
  layout: LayoutHints;
  source: Source | null;
  /** Content and hints as last opened or exported, to warn before leaving with changes. */
  saved: { document: unknown; layout: LayoutHints };

  apply(ops: readonly DocOp[]): void;
  setLayout(layout: LayoutHints): void;
  /** Content and hints changed by one action (e.g. a drag to another site): one undo step. */
  update(ops: readonly DocOp[], layout: LayoutHints): void;
  /** Starts over from a loaded file (or a new document when `source` is null). History is cleared. */
  reset(document: unknown, source: Source | null, layout?: LayoutHints): void;
  markSaved(): void;
}

export const useDocumentStore = create<DocumentState>()(
  temporal(
    (set) => ({
      document: emptyDocument(),
      layout: emptyHints(),
      source: null,
      saved: { document: emptyDocument(), layout: emptyHints() },

      apply(ops) {
        if (ops.length === 0) return;
        set((s) => ({ document: applyOps(s.document, ops) }));
      },
      setLayout(layout) {
        set({ layout });
      },
      update(ops, layout) {
        set((s) => ({ document: ops.length > 0 ? applyOps(s.document, ops) : s.document, layout }));
      },
      reset(document, source, layout = emptyHints()) {
        set({ document, source, layout, saved: { document, layout } });
        useDocumentStore.temporal.getState().clear();
      },
      markSaved() {
        set((s) => ({ saved: { document: s.document, layout: s.layout } }));
      },
    }),
    {
      // Only content and hints are history; `source` and `saved` belong to the files.
      partialize: (s) => ({ document: s.document, layout: s.layout }),
      equality: (a, b) => a.document === b.document && a.layout === b.layout,
    },
  ),
);

export const undo = () => useDocumentStore.temporal.getState().undo();
export const redo = () => useDocumentStore.temporal.getState().redo();

/**
 * True when the content equals what was loaded (undo back to it included). Layout hints are not
 * content: only the layout file changes for them.
 */
export function isUnchanged(s: Pick<DocumentState, "document" | "source">): boolean {
  return s.source !== null && jsonEqual(s.document, s.source.value);
}

/** True when there are changes not opened from or written to a file. */
export function isDirty(s: Pick<DocumentState, "document" | "layout" | "saved">): boolean {
  return !jsonEqual(s.document, s.saved.document) || !jsonEqual(s.layout, s.saved.layout);
}
