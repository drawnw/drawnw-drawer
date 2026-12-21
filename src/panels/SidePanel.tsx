// The right-hand panel: properties, circuits, segments.
import type { Graph } from "@/shared/drawing";
import type { Marks } from "@/diagram/marks";
import { cn } from "@/lib/utils";
import { type SidePanel as Tab, useUiStore } from "@/store/ui";
import { Circuits, Segments } from "./Collections";
import { Properties } from "./Properties";
import { ShowPanel } from "./ShowPanel";

const TABS: { tab: Tab; label: string }[] = [
  { tab: "properties", label: "プロパティ" },
  { tab: "show", label: "表示" },
  { tab: "circuits", label: "回線" },
  { tab: "segments", label: "セグメント" },
];

export function SidePanel({ graph, marks }: { graph: Graph; marks: Marks }) {
  const editing = useUiStore((s) => s.mode === "edit");
  const panel = useUiStore((s) => s.panel);
  const setPanel = useUiStore((s) => s.setPanel);
  return (
    <aside className="flex w-80 shrink-0 flex-col border-l" aria-label="パネル">
      <div className="flex border-b" role="tablist">
        {TABS.map(({ tab, label }) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={panel === tab}
            data-testid={`tab-${tab}`}
            onClick={() => setPanel(tab)}
            className={cn("flex-1 px-2 py-2 text-sm", panel === tab ? "border-b-2 border-primary font-semibold" : "text-muted-foreground")}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {panel === "properties" && <Properties graph={graph} />}
        {panel === "show" && <ShowPanel editing={editing} />}
        {panel === "circuits" && <Circuits marks={marks.circuits} />}
        {panel === "segments" && <Segments marks={marks.segments} />}
      </div>
    </aside>
  );
}
