// The latest check result and the YAML it was computed for (spans refer to that text).
import { create } from "zustand";
import type { CheckResult } from "@/core/protocol";

export interface DiagnosticsState {
  result: CheckResult | null;
  yaml: string;
  /** Set when the core worker failed (e.g. the WASM could not be loaded). */
  error: string | null;
  setResult(result: CheckResult, yaml: string): void;
  setError(error: string): void;
}

export const useDiagnosticsStore = create<DiagnosticsState>()((set) => ({
  result: null,
  yaml: "",
  error: null,
  setResult: (result, yaml) => set({ result, yaml, error: null }),
  setError: (error) => set({ error }),
}));
