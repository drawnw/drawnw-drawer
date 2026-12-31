// The tabs of the centre: the diagrams, the bus views and the YAML. The tab of a kind lists the
// views of that kind; it follows the view shown, and shows the view of its kind last shown.
import type { View } from "@/shared/view";
import { useSession } from "@/store/session";
import { type CenterView, useUiStore } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";

export type KindTab = Exclude<CenterView, "yaml">;

/** The tab a view is listed in: bus views in theirs, any other kind with the diagrams. */
export const tabOf = (kind: string): KindTab => (kind === "bus" ? "bus" : "diagram");

/** The views listed in a tab, in their order. */
export const viewsOf = (views: readonly View[], tab: KindTab) => views.filter((v) => tabOf(v.kind) === tab);

/** The view of each kind last shown. */
const last: Partial<Record<KindTab, string>> = {};

/** The tab of the view shown, or the diagrams when none is shown. */
function activeTab(): KindTab {
  const { activeView } = useSession.getState();
  const view = useWorkspace.getState().views.find((v) => v.id === activeView);
  return view ? tabOf(view.kind) : "diagram";
}

/**
 * Shows a tab. A kind's tab shows the view of that kind last shown, else its first; with no view of
 * its kind, the tab is empty (and offers to add one).
 */
export function showTab(tab: CenterView): void {
  if (tab !== "yaml") {
    const views = viewsOf(useWorkspace.getState().views, tab);
    const next = views.find((v) => v.id === last[tab]) ?? views[0];
    if (next) useSession.getState().setActiveView(next.id);
  }
  useUiStore.getState().setView(tab);
}

/** Shows the view (and its kind's tab). */
export function showView(id: string): void {
  useSession.getState().setActiveView(id);
  useUiStore.getState().setView(activeTab());
}

/** Leaves the YAML tab, or an empty tab, for the tab of the view shown (to show an element of it). */
export function showDiagram(): void {
  useUiStore.getState().setView(activeTab());
}

/**
 * Keeps the tab on the kind of the view shown when another view is shown (opened, added, undone,
 * …), remembering the view of each kind last shown. Returns how to stop.
 */
export function startFollowingTabs(): () => void {
  const follow = () => {
    const { activeView } = useSession.getState();
    const view = useWorkspace.getState().views.find((v) => v.id === activeView);
    if (!view) return;
    const tab = tabOf(view.kind);
    last[tab] = view.id;
    const ui = useUiStore.getState();
    if (ui.view !== "yaml" && ui.view !== tab) ui.setView(tab);
  };
  follow();
  return useSession.subscribe((s, prev) => {
    if (s.activeView !== prev.activeView) follow();
  });
}
