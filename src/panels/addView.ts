// Adding a view from a kind's tab (the tabs, or the empty tab): a view of that kind, shown.
import { T } from "@/app/text";
import type { KindTab } from "@/usecase/command/tabs";
import { addView } from "@/usecase/command/views";

/** Adds a view of the tab's kind, and shows it. */
export function addOf(tab: KindTab): void {
  if (tab === "bus") addView(T.newBusViewTitle, "bus");
  else addView(T.newViewTitle);
}
