// Circuit and segment lists: every item, including those no link uses.
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DocOp } from "@/model/docop";
import { arr, isObject, items, str } from "@/model/draft";
import { addCircuit, addSegment, removeItem, setField } from "@/model/ops";
import { useWorkspace } from "@/store/workspace";
import { renameElement } from "@/usecase/command/edit";
import { useUiStore } from "@/store/ui";
import { CheckField, SelectField, TextField } from "./fields";
import type { Severity } from "@/diagram/marks";
import { cn } from "@/lib/utils";

const doc = () => useWorkspace.getState().facts;
const apply = (ops: DocOp[]) => useWorkspace.getState().change(ops);
const set = (path: (string | number)[]) => (v: unknown) => apply(setField(doc(), path, v));

function Item({ title, severity, onDelete, children, testId }: { title: string; severity?: Severity; onDelete: () => void; children: React.ReactNode; testId?: string }) {
  const readOnly = useUiStore((s) => s.mode === "view");
  return (
    <div
      className={cn("flex flex-col gap-2 rounded-md border p-2", severity === "error" && "border-[var(--diag-error)]", severity === "warning" && "border-[var(--diag-warning)]")}
      data-testid={testId}
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{title}</span>
        {!readOnly && (
          <Button variant="ghost" size="icon" aria-label="削除" onClick={onDelete}>
            <Trash2 />
          </Button>
        )}
      </div>
      {children}
    </div>
  );
}

function AddButton({ label, onClick, testId }: { label: string; onClick: () => void; testId?: string }) {
  const readOnly = useUiStore((s) => s.mode === "view");
  if (readOnly) return null;
  return (
    <Button variant="outline" size="sm" onClick={onClick} data-testid={testId}>
      <Plus />
      {label}
    </Button>
  );
}

export function Circuits({ marks }: { marks: Map<number, Severity> }) {
  const value = useWorkspace((s) => s.facts);
  return (
    <div className="flex flex-col gap-3">
      {items(value, "circuits").map((c, i) => {
        const o = isObject(c) ? c : {};
        const p = (f: string) => ["circuits", i, f];
        return (
          <Item key={i} title={str(o.id) ?? `(circuits[${i}])`} severity={marks.get(i)} onDelete={() => apply(removeItem(doc(), "circuits", i))} testId={`circuit-${i}`}>
            <TextField label="ID" value={o.id} onCommit={(v) => v !== "" && renameElement("circuits", i, v)} />
            <TextField label="事業者 (provider)" value={o.provider} onCommit={set(p("provider"))} />
            <TextField label="サービス (service)" value={o.service} onCommit={set(p("service"))} />
            <TextField label="回線番号 (circuit_id)" value={o.circuit_id} onCommit={set(p("circuit_id"))} />
            <TextField label="帯域 (bandwidth)" value={o.bandwidth} onCommit={set(p("bandwidth"))} />
            <SelectField
              label="状態 (status)"
              value={o.status}
              options={[
                { value: "active", label: "契約中 (active)" },
                { value: "decommissioned", label: "解約済み (decommissioned)" },
              ]}
              onChange={set(p("status"))}
            />
            <TextField label="補足 (description)" value={o.description} onCommit={set(p("description"))} />
          </Item>
        );
      })}
      <AddButton label="回線を追加" onClick={() => apply(addCircuit(doc()).ops)} />
    </div>
  );
}

export function Segments({ marks }: { marks: Map<number, Severity> }) {
  const value = useWorkspace((s) => s.facts);
  const areaIds = items(value, "areas").flatMap((a) => (isObject(a) && str(a.id) ? [str(a.id)!] : []));
  return (
    <div className="flex flex-col gap-3">
      {items(value, "segments").map((g, i) => {
        const o = isObject(g) ? g : {};
        const p = (f: string) => ["segments", i, f];
        const areas = arr(o.areas);
        const toggleArea = (id: string, on: boolean | undefined) => {
          const next = on ? [...areas, id] : areas.filter((x) => x !== id);
          apply(isObject(g) ? [{ op: "set", pointer: `/segments/${i}/areas`, value: next }] : []);
        };
        return (
          <Item key={i} title={str(o.id) ?? `(segments[${i}])`} severity={marks.get(i)} onDelete={() => apply(removeItem(doc(), "segments", i))} testId={`segment-${i}`}>
            <TextField label="ID" value={o.id} onCommit={(v) => v !== "" && renameElement("segments", i, v)} />
            <TextField label="名前 (name)" value={o.name} onCommit={set(p("name"))} />
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">エリア (areas)</span>
              {areaIds.map((id) => (
                <CheckField key={id} label={id} value={areas.includes(id)} onChange={(on) => toggleArea(id, on)} />
              ))}
            </div>
            <TextField
              label="VLAN ID (vlan)"
              value={o.vlan}
              onCommit={(v) => apply(setField(doc(), p("vlan"), v === "" ? undefined : /^\d+$/.test(v) ? Number(v) : v))}
            />
            <TextField label="IPv4 (ipv4)" value={o.ipv4} onCommit={set(p("ipv4"))} />
            <TextField label="IPv6 (ipv6)" value={o.ipv6} onCommit={set(p("ipv6"))} />
            <TextField label="補足 (description)" value={o.description} onCommit={set(p("description"))} />
          </Item>
        );
      })}
      <AddButton label="セグメントを追加" testId="add-segment" onClick={() => apply(addSegment(doc(), areaIds.slice(0, 1)).ops)} />
    </div>
  );
}
