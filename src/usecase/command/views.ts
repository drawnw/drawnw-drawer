// Views: adding, removing, renaming, choosing what they show; and undo / redo, which
// show a view the step changed.
import { isObject, items } from "@/model/draft";
import type { Show, View } from "@/shared/view";
import { newView } from "@/view/read";
import { useSession } from "@/store/session";
import { redoStep, undoStep, useWorkspace } from "@/store/workspace";
import { fileNameOf } from "./files";
import { serial } from "./commit";
import { tabOf } from "./tabs";

let viewCount = 0;
/** A new view id, distinct from those open (ids are not saved). */
export function nextViewId(views: readonly View[]): string {
  let id: string;
  do id = `view-${++viewCount}`;
  while (views.some((v) => v.id === id));
  return id;
}

/** A title not used by another view: `title`, else `title 2`, `title 3`, … */
export function freeTitle(views: readonly View[], title: string): string {
  const used = new Set(views.map((v) => v.title));
  if (!used.has(title)) return title;
  for (let n = 2; ; n++) if (!used.has(`${title} ${n}`)) return `${title} ${n}`;
}

/** The segment ids in the facts, each once, as written. */
function segmentIds(facts: unknown): string[] {
  return [...new Set(items(facts, "segments").flatMap((s) => (isObject(s) && typeof s.id === "string" ? [s.id] : [])))];
}

/**
 * Adds a view of the facts open, of kind `kind`, nothing placed, and shows it. A diagram shows
 * everything; a bus view every segment there is now. Returns its id.
 */
export function addView(title: string, kind: "diagram" | "bus" = "diagram"): string {
  const { views, facts } = useWorkspace.getState();
  const id = nextViewId(views);
  const show: Show = kind === "bus" ? { segments: segmentIds(facts) } : {};
  const view = newView(id, fileNameOf(facts), freeTitle(views, title), kind, show);
  useWorkspace.getState().update(null, (vs) => [...vs, view]);
  useSession.getState().setActiveView(id);
  return id;
}

/** Adds a copy of a view (what it shows and its cells) after it, and shows it. Returns its id. */
export function duplicateView(id: string): string | null {
  const { views } = useWorkspace.getState();
  const index = views.findIndex((v) => v.id === id);
  if (index < 0) return null;
  const copy = { ...views[index]!, id: nextViewId(views), title: freeTitle(views, views[index]!.title) };
  useWorkspace.getState().update(null, (vs) => [...vs.slice(0, index + 1), copy, ...vs.slice(index + 1)]);
  useSession.getState().setActiveView(copy.id);
  return copy.id;
}

/** Removes a view; the one next to it of the same kind is shown, else the one next to it. */
export function removeView(id: string): void {
  const { views } = useWorkspace.getState();
  const index = views.findIndex((v) => v.id === id);
  if (index < 0) return;
  useWorkspace.getState().update(null, (vs) => vs.filter((v) => v.id !== id));
  const session = useSession.getState();
  const shown = session.activeView;
  session.forgetView(id);
  if (shown === id) {
    const rest = views.filter((v) => v.id !== id);
    const kind = tabOf(views[index]!.kind);
    const after = rest.slice(index).find((v) => tabOf(v.kind) === kind) ?? rest.slice(0, index).reverse().find((v) => tabOf(v.kind) === kind);
    session.setActiveView(after?.id ?? rest[Math.min(index, rest.length - 1)]?.id ?? null);
  }
}

/** Changes a view: its title (kept distinct) or what it shows. */
export function editView(id: string, change: { title?: string; show?: Show }): void {
  useWorkspace.getState().update(null, (vs) =>
    vs.map((v) => {
      if (v.id !== id) return v;
      const title = change.title !== undefined ? freeTitle(vs.filter((o) => o.id !== id), change.title) : v.title;
      return { ...v, title, ...(change.show ? { show: change.show } : {}) };
    }),
  );
}

/**
 * After undo / redo: shows a view the step changed, unless the view shown is one of them (or the
 * step changed the facts only).
 */
function follow(changed: string[]): void {
  const session = useSession.getState();
  const views = useWorkspace.getState().views;
  if (session.activeView !== null && views.some((v) => v.id === session.activeView) && (changed.length === 0 || changed.includes(session.activeView))) return;
  const next = changed.find((id) => views.some((v) => v.id === id)) ?? views[0]?.id ?? null;
  session.setActiveView(next);
}

// After any command still running (`serial`), so a step being made is not undone half-way.
export const undo = serial((): void => follow(undoStep()));

export const redo = serial((): void => follow(redoStep()));
