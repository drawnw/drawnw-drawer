// The kinds of diagram the drawer can draw (spec `kind`).
import { bus } from "./bus";
import { diagram } from "./diagram";
import type { Kind } from "./types";

export type { Kind, Loose } from "./types";

const KINDS: Record<string, Kind> = { diagram, bus };

/** The kind named in a view, or undefined if the drawer cannot draw it. */
export function kindOf(name: string): Kind | undefined {
  return Object.hasOwn(KINDS, name) ? KINDS[name] : undefined;
}
