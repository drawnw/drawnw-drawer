// The document as the drawer holds it: anything `parse` returns, valid or not.
// The types say what a field is when it is well-formed; code must still not assume it is.
import type { DrawnwDocument } from "@drawnw/core/types";

export type DeepPartial<T> = T extends readonly (infer U)[]
  ? DeepPartial<U>[]
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;

export type Draft = DeepPartial<DrawnwDocument>;

/** Collections whose items have an `id`. */
export const COLLECTIONS = ["areas", "devices", "clouds", "circuits", "segments"] as const;
export type Collection = (typeof COLLECTIONS)[number];

export type JsonObject = { [key: string]: unknown };

export function isObject(v: unknown): v is JsonObject {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** The array at `v`, or an empty array if it is not one. */
export function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/** `v` if it is a non-empty string. */
export function str(v: unknown): string | undefined {
  return typeof v === "string" && v !== "" ? v : undefined;
}

/** Items of a top-level collection, as (possibly malformed) objects. */
export function items(doc: unknown, key: string): unknown[] {
  return isObject(doc) ? arr(doc[key]) : [];
}

/** Index of the first item of `collection` whose id is `id`, or -1. */
export function indexOfId(doc: unknown, collection: Collection, id: string): number {
  return items(doc, collection).findIndex((it) => isObject(it) && it.id === id);
}

/** A new document (start from `drawnw` and `network.id` only). */
export function emptyDocument(id = "network"): Draft {
  return { drawnw: "0.3.0", network: { id } };
}

/** The text of `emptyDocument()`, as the reference writes it. */
export function emptyText(): string {
  return 'drawnw: "0.3.0"\nnetwork:\n  id: network\n';
}

/** What to call an item on screen: its name, else its id. */
export function labelOf(item: unknown): string | undefined {
  return isObject(item) ? (str(item.name) ?? str(item.id)) : undefined;
}
