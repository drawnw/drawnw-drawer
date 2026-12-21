// What the view shown draws (spec show): the elements included and excluded, and
// the link types. Read only when viewing. Not shown for now: its tab is hidden.
import { useMemo } from "react";
import { T } from "@/app/text";
import { LINK_TYPE_LABEL, ROLE_LABEL } from "@/model/labels";
import type { Filter, Show } from "@/shared/view";
import { useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";
import { editView } from "@/usecase/command/views";
import { choices, FILTER_KINDS, LINK_TYPES, linksShown, toggled, toggledLink, withFilter } from "./show";

function FilterChecks({ which, show, options, editing, onChange }: { which: "include" | "exclude"; show: Show; options: ReturnType<typeof choices>; editing: boolean; onChange: (show: Show) => void }) {
  const filter: Filter | undefined = show[which];
  return (
    <div className="space-y-1">
      {FILTER_KINDS.map((kind) =>
        options[kind].length === 0 ? null : (
          <div key={kind}>
            <div className="text-xs text-muted-foreground">{T.filterKinds[kind]}</div>
            <div className="flex flex-wrap gap-x-3">
              {options[kind].map((id) => (
                <label key={id} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    disabled={!editing}
                    checked={filter?.[kind]?.includes(id) ?? false}
                    onChange={() => onChange(withFilter(show, which, toggled(filter, kind, id)))}
                    data-testid={`show-${which}-${kind}-${id}`}
                  />
                  {kind === "roles" ? (ROLE_LABEL[id] ?? id) : id}
                </label>
              ))}
            </div>
          </div>
        ),
      )}
    </div>
  );
}

export function ShowPanel({ editing }: { editing: boolean }) {
  const facts = useWorkspace((s) => s.facts);
  const active = useSession((s) => s.activeView);
  const view = useWorkspace((s) => s.views.find((v) => v.id === active));
  const options = useMemo(() => choices(facts), [facts]);
  if (!view) return null;
  const set = (show: Show) => editView(view.id, { show });
  const links = linksShown(view.show);
  return (
    <section className="space-y-3 text-sm" data-testid="show-panel">
      <div>
        <h3 className="font-semibold">{T.showInclude}</h3>
        {view.show.include === undefined && <p className="text-xs text-muted-foreground">{T.showIncludeAll}</p>}
        <FilterChecks which="include" show={view.show} options={options} editing={editing} onChange={set} />
      </div>
      <div>
        <h3 className="font-semibold">{T.showExclude}</h3>
        <FilterChecks which="exclude" show={view.show} options={options} editing={editing} onChange={set} />
      </div>
      <div>
        <h3 className="font-semibold">{T.showLinks}</h3>
        <div className="flex gap-3">
          {LINK_TYPES.map((t) => (
            <label key={t} className="flex items-center gap-1">
              <input type="checkbox" disabled={!editing} checked={links.includes(t)} onChange={() => set(toggledLink(view.show, t))} data-testid={`show-link-${t}`} />
              {LINK_TYPE_LABEL[t] ?? t}
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}
