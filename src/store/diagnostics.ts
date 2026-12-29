// The latest check results: the drawnw file's and the YAML it was computed for (spans refer to
// that text), and each view file's.
import { create } from "zustand";
import type { CheckResult } from "@/shared/check";

/** A view file checked (its schema, and its cells against the facts). */
export interface ViewCheck {
  /** The view's id. */
  view: string;
  title: string;
  result: CheckResult;
}

export interface DiagnosticsState {
  result: CheckResult | null;
  yaml: string;
  /** The views, in their order (those with nothing to report too). */
  views: ViewCheck[];
  /** Set when the core worker failed (e.g. the WASM could not be loaded). */
  error: string | null;
  setResult(result: CheckResult, yaml: string): void;
  setError(error: string): void;
  setViews(views: ViewCheck[]): void;
}

export const useDiagnosticsStore = create<DiagnosticsState>()((set) => ({
  result: null,
  yaml: "",
  error: null,
  views: [],
  setResult: (result, yaml) => set({ result, yaml, error: null }),
  setError: (error) => set({ error }),
  setViews: (views) => set({ views }),
}));
