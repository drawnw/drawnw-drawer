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

  apply(ops: readonly DocOp[]): void;
  setLayout(layout: LayoutHints): void;
  /** Content and hints changed by one action (e.g. a drag to another site): one undo step. */
  update(ops: readonly DocOp[], layout: LayoutHints): void;
  /** Starts over from a loaded file (or a new document when `source` is null). History is cleared. */
  reset(document: unknown, source: Source | null, layout?: LayoutHints): void;
}

export const useDocumentStore = create<DocumentState>()(
  temporal(
    (set) => ({
      document: emptyDocument(),
      layout: emptyHints(),
      source: null,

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
        set({ document, source, layout });
        useDocumentStore.temporal.getState().clear();
      },
    }),
    {
      // Only content and hints are history; `source` belongs to the loaded file.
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
