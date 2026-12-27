// Messages between the main thread and the core worker.
// The worker exposes a CoreApi; the client calls it by method name.
import type { ApplyEditsResult, CheckResult, Edit, ParseResult } from "@drawnw/core";

export type { ApplyEditsResult, CheckResult, Diagnostic, Edit, ParseResult } from "@drawnw/core";

export interface CoreApi {
  version(): string;
  parse(src: string, lang?: string): ParseResult;
  check(src: string, lang?: string): CheckResult;
  /** Applies edits to the drawnw file's text, keeping its comments (all or nothing). */
  applyEdits(src: string, edits: Edit[], lang?: string): ApplyEditsResult;
}

export type Method = keyof CoreApi;

export interface Request<M extends Method = Method> {
  id: number;
  method: M;
  args: Parameters<CoreApi[M]>;
}

export type Response =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string };
