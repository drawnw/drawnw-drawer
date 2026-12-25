// The tabs of the views: one tab per view. Editing, they can also be added,
// copied, renamed (double click) and removed; viewing, only switched.
import { Copy, Plus, Rows3, X } from "lucide-react";
import { useState } from "react";
import { T } from "@/app/text";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";
import { addView, duplicateView, editView, removeView } from "@/usecase/command/views";

function Title({ id, title, editing }: { id: string; title: string; editing: boolean }) {
  const [renaming, setRenaming] = useState(false);
  if (!renaming) {
    return (
      <span onDoubleClick={() => editing && setRenaming(true)} title={editing ? T.renameView : undefined} className="truncate">
        {title}
      </span>
    );
  }
  const done = (value: string) => {
    setRenaming(false);
    if (value.trim() !== "" && value !== title) editView(id, { title: value.trim() });
  };
  return (
    <input
      autoFocus
      aria-label={T.viewTitle}
      defaultValue={title}
      data-testid={`view-title-${id}`}
      className="w-32 rounded-sm border px-1"
      onBlur={(e) => done(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") done(e.currentTarget.value);
        if (e.key === "Escape") setRenaming(false);
      }}
    />
  );
}

export function ViewTabs({ editing }: { editing: boolean }) {
  const views = useWorkspace((s) => s.views);
  const active = useSession((s) => s.activeView);
  const setActive = useSession((s) => s.setActiveView);
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b px-2 text-sm" role="tablist" data-testid="view-tabs">
      {views.map((v) => (
        <div
          key={v.id}
          role="tab"
          aria-selected={v.id === active}
          data-testid={`view-tab-${v.id}`}
          onClick={() => setActive(v.id)}
          className={cn("flex max-w-48 cursor-pointer items-center gap-1 px-3 py-1.5", v.id === active ? "border-b-2 border-primary font-semibold" : "text-muted-foreground")}
        >
          {v.kind === "bus" && (
            <span className="rounded-sm border px-1 text-[0.625rem] leading-4 text-muted-foreground" data-testid={`view-kind-${v.id}`}>
              {T.busBadge}
            </span>
          )}
          <Title id={v.id} title={v.title} editing={editing} />
          {editing && v.id === active && (
            <>
              <Button variant="ghost" size="icon" className="size-5" aria-label={T.duplicateView} title={T.duplicateView} onClick={(e) => (e.stopPropagation(), duplicateView(v.id))} data-testid="view-duplicate">
                <Copy className="size-3" />
              </Button>
              {views.length > 1 && (
                <Button variant="ghost" size="icon" className="size-5" aria-label={T.deleteView} title={T.deleteView} onClick={(e) => (e.stopPropagation(), removeView(v.id))} data-testid="view-delete">
                  <X className="size-3" />
                </Button>
              )}
            </>
          )}
        </div>
      ))}
      {editing && (
        <>
          <Button variant="ghost" size="icon" className="size-6" aria-label={T.addView} title={T.addView} onClick={() => addView(T.newViewTitle)} data-testid="view-add">
            <Plus className="size-4" />
          </Button>
          <Button variant="ghost" size="icon" className="size-6" aria-label={T.addBusView} title={T.addBusView} onClick={() => addView(T.newBusViewTitle, "bus")} data-testid="view-add-bus">
            <Rows3 className="size-4" />
          </Button>
        </>
      )}
    </div>
  );
}
