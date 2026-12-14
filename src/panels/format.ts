/** Shows a value of any type as text (malformed values are shown, not hidden). */
export function asText(v: unknown): string {
  if (v === undefined || v === null) return "";
  return typeof v === "string" ? v : JSON.stringify(v);
}
