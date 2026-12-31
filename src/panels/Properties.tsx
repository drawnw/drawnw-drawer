// The properties panel: edits the selected element, or the network when nothing is.
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { type Graph, TAP } from "@/shared/drawing";
import type { Membership } from "@/shared/taps";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DocOp } from "@/model/docop";
import { arr, isObject, items, str } from "@/model/draft";
import { itemKeys, resolveKey } from "@/model/keys";
import { CLOUD_KIND_LABEL, LINK_TYPE_LABEL, ROLE_LABEL } from "@/model/labels";
import { addCircuit, DEVICE_ROLES, declareInterfaces, setField } from "@/model/ops";
import { pointer } from "@/model/docop";
import { T } from "@/app/text";
import { useWorkspace } from "@/store/workspace";
import { coreMemberships } from "@/usecase/command/addresses";
import { changeFacts, deleteShown, renameElement, renameIface } from "@/usecase/command/edit";
import { useUiStore } from "@/store/ui";
import { CheckField, SelectField, TextField } from "./fields";
import { asText } from "./format";

type Path = (string | number)[];

const doc = () => useWorkspace.getState().facts;
const apply = (ops: DocOp[]) => changeFacts(ops);
const set = (path: Path) => (v: unknown) => apply(setField(doc(), path, v));

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function IdField({ collection, index, value }: { collection: "areas" | "devices" | "clouds" | "segments"; index: number; value: unknown }) {
  const select = useUiStore((s) => s.select);
  const kind = ({ areas: "area", devices: "device", clouds: "cloud", segments: "segment" } as const)[collection];
  return (
    <TextField
      label="ID"
      value={value}
      testId="prop-id"
      onCommit={(v) => {
        if (v === "") return; // an empty id would detach the element from everything
        // The cells of every view follow the new id, in the same undo step.
        // Keep the element selected under its new key (an index key if the id is now shared),
        // once the facts have it.
        void renameElement(collection, index, v).then(() => select(itemKeys(doc(), kind)[index] ?? null));
      }}
    />
  );
}

function NetworkProps({ value }: { value: unknown }) {
  const n = isObject(value) && isObject(value.network) ? value.network : {};
  const ensure = (field: string) => (v: unknown) =>
    apply(isObject(value) && isObject(value.network) ? setField(doc(), ["network", field], v) : [{ op: "set", pointer: "/network", value: { [field]: v } }]);
  return (
    <Section title="ネットワーク">
      <TextField label="ID" value={n.id} onCommit={(v) => v !== "" && ensure("id")(v)} testId="prop-network-id" />
      <TextField label="名前 (name)" value={n.name} onCommit={ensure("name")} testId="prop-network-name" />
      <TextField label="補足 (description)" value={n.description} onCommit={ensure("description")} />
    </Section>
  );
}

/** Ids of the areas, for choosing one (`except` leaves out an area's own id). */
function areaOptions(value: unknown, except?: unknown) {
  return items(value, "areas").flatMap((a) => {
    const id = isObject(a) ? str(a.id) : undefined;
    return id !== undefined && id !== except ? [{ value: id, label: id }] : [];
  });
}

function AreaProps({ index, area, value }: { index: number; area: Record<string, unknown>; value: unknown }) {
  const p = (f: string): Path => ["areas", index, f];
  return (
    <Section title="エリア">
      <IdField collection="areas" index={index} value={area.id} />
      <TextField label="名前 (name)" value={area.name} onCommit={set(p("name"))} testId="prop-name" />
      {/* Which frame the area is drawn in (also changed by dragging the frame). */}
      <SelectField label="親エリア (parent)" value={area.parent} options={areaOptions(value, area.id)} onChange={set(p("parent"))} testId="prop-parent" />
      <TextField label="所在地 (location)" value={area.location} onCommit={set(p("location"))} />
      <TextField label="補足 (description)" value={area.description} onCommit={set(p("description"))} />
    </Section>
  );
}

function InterfaceProps({ device, index, iface }: { device: number; index: number; iface: Record<string, unknown> }) {
  const p = (f: string): Path => ["devices", device, "interfaces", index, f];
  const readOnly = useUiStore((s) => s.mode === "view");
  return (
    <div className="flex flex-col gap-2 rounded-md border p-2">
      <div className="flex items-end gap-1">
        <div className="flex-1">
          <TextField
            label="ID"
            value={iface.id}
            onCommit={(v) => v !== "" && renameIface(device, index, v)}
            testId={`prop-if-id-${index}`}
          />
        </div>
        {!readOnly && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="IF を削除"
            onClick={() => apply([{ op: "remove", pointer: pointer("devices", device, "interfaces", index) }])}
          >
            <Trash2 />
          </Button>
        )}
      </div>
      <TextField label="名前 (name)" value={iface.name} onCommit={set(p("name"))} testId={`prop-if-name-${index}`} />
      <TextField label="IPv4" value={iface.ipv4} onCommit={set(p("ipv4"))} testId={`prop-if-ipv4-${index}`} />
      <TextField label="IPv6" value={iface.ipv6} onCommit={set(p("ipv6"))} testId={`prop-if-ipv6-${index}`} />
      <TextField label="LAG" value={iface.lag} onCommit={set(p("lag"))} />
      <CheckField label="管理用 (mgmt)" value={iface.mgmt} onChange={set(p("mgmt"))} />
      <InterfaceSegments device={device} index={index} />
      <TextField label="補足 (description)" value={iface.description} onCommit={set(p("description"))} />
    </div>
  );
}

/**
 * Which segment each interface belongs to, read by drawnw-core from the addresses (drawnw spec
 * §7), again whenever the facts change.
 */
function useMemberships(): readonly Membership[] {
  const facts = useWorkspace((s) => s.facts);
  const [memberships, setMemberships] = useState<readonly Membership[]>([]);
  useEffect(() => {
    let current = true;
    coreMemberships(facts).then(
      (m) => current && setMemberships(m),
      () => current && setMemberships([]),
    );
    return () => {
      current = false;
    };
  }, [facts]);
  return memberships;
}

/** The segment an interface belongs to, from its addresses: shown, not chosen. */
function InterfaceSegments({ device, index }: { device: number; index: number }) {
  const memberships = useMemberships();
  const m = memberships.find((x) => x.interface === pointer("devices", device, "interfaces", index));
  const text = m?.segment !== undefined ? T.segmentByAddress(m.segment) : m && m.candidates.length > 1 ? T.segmentUndecided(m.candidates) : T.segmentNone;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">セグメント</span>
      <span className="text-sm" data-testid="iface-segment">
        {text}
      </span>
    </div>
  );
}

function AddInterface({ deviceId }: { deviceId: string | undefined }) {
  const [id, setId] = useState("");
  const readOnly = useUiStore((s) => s.mode === "view");
  if (readOnly || deviceId === undefined) return null;
  const add = () => {
    if (id.trim() === "") return;
    apply(declareInterfaces(doc(), [{ device: deviceId, interface: id.trim() }]));
    setId("");
  };
  return (
    <div className="flex gap-1">
      <Input className="h-8" placeholder="IF の ID" value={id} onChange={(e) => setId(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
      <Button variant="outline" size="sm" onClick={add}>
        追加
      </Button>
    </div>
  );
}

function DeviceProps({ index, device, value }: { index: number; device: Record<string, unknown>; value: unknown }) {
  const p = (f: string): Path => ["devices", index, f];
  return (
    <Section title="機器">
      <IdField collection="devices" index={index} value={device.id} />
      <TextField label="名前 (name)" value={device.name} onCommit={set(p("name"))} testId="prop-name" />
      <SelectField
        label="役割 (role)"
        value={device.role}
        options={DEVICE_ROLES.map((r) => ({ value: r, label: `${ROLE_LABEL[r]} (${r})` }))}
        onChange={set(p("role"))}
        testId="prop-role"
      />
      <SelectField label="エリア (area)" value={device.area} options={areaOptions(value)} onChange={set(p("area"))} testId="prop-area" />
      <TextField label="機種 (platform)" value={device.platform} onCommit={set(p("platform"))} />
      <TextField label="冗長グループ (redundancy_group)" value={device.redundancy_group} onCommit={set(p("redundancy_group"))} />
      <TextField label="補足 (description)" value={device.description} onCommit={set(p("description"))} />
      <h3 className="pt-2 text-xs font-semibold text-muted-foreground">インターフェース</h3>
      {arr(device.interfaces).map((f, i) =>
        isObject(f) ? <InterfaceProps key={`${i}:${asText(f.id)}`} device={index} index={i} iface={f} /> : null,
      )}
      <AddInterface deviceId={str(device.id)} />
    </Section>
  );
}

function CloudProps({ index, cloud }: { index: number; cloud: Record<string, unknown> }) {
  const p = (f: string): Path => ["clouds", index, f];
  return (
    <Section title="クラウド">
      <IdField collection="clouds" index={index} value={cloud.id} />
      <TextField label="名前 (name)" value={cloud.name} onCommit={set(p("name"))} testId="prop-name" />
      <SelectField
        label="種別 (kind)"
        value={cloud.kind}
        options={Object.entries(CLOUD_KIND_LABEL).map(([k, l]) => ({ value: k, label: `${l} (${k})` }))}
        onChange={set(p("kind"))}
      />
      <TextField label="補足 (description)" value={cloud.description} onCommit={set(p("description"))} />
    </Section>
  );
}

/** A segment picked out as a bus (kind bus): what it is called and its networks. */
function SegmentProps({ index, segment }: { index: number; segment: Record<string, unknown> }) {
  const p = (f: string): Path => ["segments", index, f];
  return (
    <Section title="セグメント">
      <IdField collection="segments" index={index} value={segment.id} />
      <TextField label="名前 (name)" value={segment.name} onCommit={set(p("name"))} testId="prop-name" />
      <TextField label="IPv4 (ipv4)" value={segment.ipv4} onCommit={set(p("ipv4"))} />
      <TextField label="IPv6 (ipv6)" value={segment.ipv6} onCommit={set(p("ipv6"))} />
      <TextField label="補足 (description)" value={segment.description} onCommit={set(p("description"))} />
      <p className="text-xs text-muted-foreground">{T.segmentHelp}</p>
    </Section>
  );
}

/** A line from an interface to a bus (kind bus). */
function TapProps({ device, iface, segment }: { device: string; iface: string; segment: string }) {
  return (
    <Section title={T.tapLine}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm" data-testid="tap-props">
        <dt className="text-muted-foreground">機器</dt>
        <dd>{device}</dd>
        <dt className="text-muted-foreground">IF</dt>
        <dd>{iface}</dd>
        <dt className="text-muted-foreground">セグメント</dt>
        <dd>{segment}</dd>
      </dl>
      <p className="text-xs text-muted-foreground">{T.tapLineHelp}</p>
    </Section>
  );
}

function endpointText(ep: unknown): string {
  if (!isObject(ep)) return asText(ep);
  if (ep.unknown === true) return "?（接続先不明）";
  if (ep.none === true) return "×（接続先なし）";
  if (ep.cloud !== undefined) return `☁ ${asText(ep.cloud)}`;
  return `${asText(ep.device)} : ${asText(ep.interface)}`;
}

function LinkProps({ index, link }: { index: number; link: Record<string, unknown> }) {
  const p = (f: string): Path => ["links", index, f];
  const eps = arr(link.endpoints);
  return (
    <Section title="線">
      <SelectField
        label="種類 (type)"
        value={link.type}
        options={Object.entries(LINK_TYPE_LABEL).map(([k, l]) => ({ value: k, label: `${l} (${k})` }))}
        onChange={set(p("type"))}
        testId="prop-link-type"
      />
      {(link.type === "carrier" || link.circuit !== undefined) && <LinkCircuit index={index} link={link} />}
      <div className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted-foreground">両端 (endpoints)</span>
        <span>{endpointText(eps[0])}</span>
        <span>{endpointText(eps[1])}</span>
      </div>
      {(link.type === "cable" || link.label !== undefined) && <TextField label="ラベル (label)" value={link.label} onCommit={set(p("label"))} />}
      {(link.type === "cable" || link.speed !== undefined) && <TextField label="速度 (speed)" value={link.speed} onCommit={set(p("speed"))} />}
      {(link.type === "cable" || link.media !== undefined) && <TextField label="媒体 (media)" value={link.media} onCommit={set(p("media"))} />}
      <TextField label="補足 (description)" value={link.description} onCommit={set(p("description"))} />
    </Section>
  );
}

/** The circuit of a carrier link: pick one, or create one on the spot. */
function LinkCircuit({ index, link }: { index: number; link: Record<string, unknown> }) {
  const value = useWorkspace((s) => s.facts);
  const readOnly = useUiStore((s) => s.mode === "view");
  const ids = items(value, "circuits").flatMap((c) => (isObject(c) && str(c.id) ? [str(c.id)!] : []));
  const create = () => {
    const r = addCircuit(doc());
    apply([...r.ops, { op: "set", pointer: pointer("links", index, "circuit"), value: r.id }]);
    useUiStore.getState().setPanel("circuits");
  };
  return (
    <div className="flex items-end gap-1">
      <div className="flex-1">
        <SelectField
          label="回線 (circuit)"
          value={link.circuit}
          options={ids.map((id) => ({ value: id, label: id }))}
          onChange={set(["links", index, "circuit"])}
          testId="prop-circuit"
        />
      </div>
      {!readOnly && (
        <Button variant="outline" size="sm" onClick={create} data-testid="new-circuit">
          新規
        </Button>
      )}
    </div>
  );
}

export function Properties({ graph }: { graph: Graph }) {
  const value = useWorkspace((s) => s.facts);
  const selected = useUiStore((s) => s.selected);

  const editing = useUiStore((s) => s.mode === "edit");
  let body: React.ReactNode = <NetworkProps value={value} />;
  let deletable = false;
  if (selected !== null) {
    const node = graph.nodes.find((n) => n.key === selected);
    const at = resolveKey(value, selected);
    const item = at ? items(value, at.collection)[at.index] : undefined;
    const tap = graph.edges.find((e) => e.key === selected && e.type === TAP);
    const labelOf = (key: string) => {
      const n = graph.nodes.find((x) => x.key === key);
      return n && "label" in n ? n.label : key;
    };
    if (tap) {
      body = <TapProps device={labelOf(tap.source)} iface={tap.sourcePort ?? ""} segment={labelOf(tap.target)} />;
    } else if (node?.kind === "unknown" || node?.kind === "none") {
      const [title, mark] = node.kind === "unknown" ? [T.unknownEndpoint, "?"] : [T.noneEndpoint, "×"];
      body = (
        <Section title={`${title} (${mark})`}>
          <p className="text-sm text-muted-foreground">
            {node.link < 0
              ? `つながっていない ${mark} は保存されません。機器から線をつなぐと、その端が${title}になります。`
              : `${title}の端です。${mark} から機器へ線を引き直すと、その機器の IF に置き換わります。削除すると線ごと消えます。`}
          </p>
        </Section>
      );
      deletable = true;
    } else if (node?.kind === "missing") {
      body = (
        <Section title="参照先なし">
          <p className="text-sm text-muted-foreground">{T.missingRef(node.ref)}。削除すると線ごと消えます。</p>
        </Section>
      );
      deletable = true;
    } else if (at && isObject(item)) {
      deletable = true;
      body =
        at.collection === "areas" ? <AreaProps index={at.index} area={item} value={value} /> :
        at.collection === "devices" ? <DeviceProps index={at.index} device={item} value={value} /> :
        at.collection === "clouds" ? <CloudProps index={at.index} cloud={item} /> :
        at.collection === "segments" ? <SegmentProps index={at.index} segment={item} /> :
        <LinkProps index={at.index} link={item} />;
    }
  }
  return (
    <div className="relative flex flex-col gap-4" data-testid="properties">
      {body}
      {editing && deletable && (
        // Beside the section heading. Same as the Delete key.
        <Button
          variant="ghost"
          size="sm"
          className="absolute -top-1 right-0 text-destructive hover:text-destructive"
          title={`${T.delete} (Delete)`}
          onClick={() => (void deleteShown(graph, selected!), useUiStore.getState().select(null))}
          data-testid="delete-selected"
        >
          <Trash2 />
          {T.delete}
        </Button>
      )}
    </div>
  );
}
