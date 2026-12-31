// Messages between the main thread and the core worker.
// The worker exposes a CoreApi; the client calls it by method name.
import type { ApplyEditsResult, CheckResult, Edit, ParseResult } from "@drawnw/core";
import type { Membership, Tap } from "@/shared/taps";

export type { ApplyEditsResult, CheckResult, Diagnostic, Edit, ParseResult } from "@drawnw/core";

export interface CoreApi {
  version(): string;
  parse(src: string, lang?: string): ParseResult;
  check(src: string, lang?: string): CheckResult;
  /** Applies edits to a drawnw file's or a view file's text, keeping its comments (all or nothing). */
  applyEdits(src: string, edits: Edit[], lang?: string): ApplyEditsResult;
  /** Checks a view file, and with `facts` (the drawnw file's text) matches its cells with them. */
  checkLayout(src: string, facts?: string | null, lang?: string): CheckResult;
  /** Which segment each interface with an address belongs to (a value, a draft too). */
  memberships(facts: unknown): Membership[];
  /** The lines of kind bus in the facts (a value, a draft too). */
  taps(facts: unknown): Tap[];
  /** The host part of an interface address in a network, or undefined when it is not in it. */
  hostPart(address: string, network: string, family: "ipv4" | "ipv6"): string | undefined;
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
