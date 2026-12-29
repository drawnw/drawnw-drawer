import { useSession } from "@/store/session";
import { useUiStore } from "@/store/ui";
import { type Part, placePart } from "@/usecase/command/drag";
import { DeviceIcon } from "@/diagram/icons";
import { PART_MIME, PARTS, setDraggedPart } from "./partList";

const PART_MARK: Record<Exclude<Part["kind"], "device">, string> = { area: "▭", cloud: "☁", unknown: "?", none: "×" };

/** Adds a part to the view shown by a click, and selects it. */
function add(part: Part) {
  const view = useSession.getState().activeView;
  if (view !== null) void placePart(view, part).then((key) => useUiStore.getState().select(key));
}

/** The parts list: drag a part onto the canvas, or click to add it. */
export function Parts() {
  return (
    <aside className="flex w-48 shrink-0 flex-col gap-0.5 overflow-y-auto border-r p-2" aria-label="部品">
      <h2 className="px-2 pb-1 text-xs font-semibold text-muted-foreground">部品</h2>
      {PARTS.map(({ part, label }) => (
        <button
          key={label}
          type="button"
          draggable
          data-testid={`part-${part.kind === "device" ? part.role : part.kind}`}
          onDragStart={(e) => {
            e.dataTransfer.setData(PART_MIME, JSON.stringify(part));
            e.dataTransfer.effectAllowed = "copy";
            setDraggedPart(part);
          }}
          onDragEnd={() => setDraggedPart(null)}
          onClick={() => add(part)}
          className="flex cursor-grab items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-muted"
        >
          <span className="flex w-8 justify-center">
            {part.kind === "device" ? (
              <span className="scale-75">
                <DeviceIcon role={part.role} />
              </span>
            ) : (
              <span className="text-base">{PART_MARK[part.kind]}</span>
            )}
          </span>
          {label}
        </button>
      ))}
    </aside>
  );
}
