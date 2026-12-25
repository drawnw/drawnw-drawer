// Asks what a line drawn from a device to a bus (kind bus) puts in the segment: one of the device's
// interfaces not drawn to the bus yet (or a new one), and its address there. The line is drawn only
// for an address in the segment's networks (spec §4 bus B-4).
import { useState } from "react";
import { T } from "@/app/text";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Graph } from "@/shared/drawing";
import { type Tapping, useUiStore } from "@/store/ui";
import { drawTap, inNetworks } from "@/usecase/command/edit";
import { remoteElk } from "@/usecase/scene";

/** The address of an interface to start from: one in the segment's networks, else the one of the segment's kind. */
function addressOf(tapping: Tapping, id: string): string {
  const f = tapping.interfaces.find((x) => x.id === id);
  if (!f) return "";
  const written = [f.ipv4, f.ipv6].filter((a): a is string => a !== undefined);
  return written.find((a) => inNetworks(a, tapping.networks)) ?? (tapping.networks.ipv4 !== undefined ? f.ipv4 : f.ipv6) ?? "";
}

function Ask({ tapping, graph }: { tapping: Tapping; graph: Graph }) {
  const first = tapping.interfaces[0]?.id ?? tapping.fresh;
  const [iface, setIface] = useState(first);
  const [address, setAddress] = useState(addressOf(tapping, first));
  const close = () => useUiStore.getState().setTapping(null);
  const label = (key: string) => {
    const n = graph.nodes.find((x) => x.key === key);
    return n && "label" in n ? n.label : key;
  };
  const networks = [tapping.networks.ipv4, tapping.networks.ipv6].filter((n) => n !== undefined).join(" / ");
  const done = () => {
    const id = iface.trim();
    if (id === "") return;
    close();
    void drawTap(remoteElk, graph, tapping.device, id, tapping.segment, address.trim()).then((drawn) => drawn || useUiStore.getState().setNotice(T.tapNotDrawn));
  };
  const enter = (e: React.KeyboardEvent) => e.key === "Enter" && done();
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{T.tapTitle}</DialogTitle>
        <DialogDescription>{T.tapDescription(label(tapping.device), label(tapping.segment))}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1">
        <Label htmlFor="tap-interface">{T.tapInterface}</Label>
        <Input
          id="tap-interface"
          autoFocus
          list="tap-interfaces"
          value={iface}
          onChange={(e) => {
            setIface(e.target.value);
            // A known interface brings its address.
            if (tapping.interfaces.some((x) => x.id === e.target.value)) setAddress(addressOf(tapping, e.target.value));
          }}
          onKeyDown={enter}
          data-testid="tap-interface"
        />
        <datalist id="tap-interfaces">
          {tapping.interfaces.map((f) => (
            <option key={f.id} value={f.id} />
          ))}
        </datalist>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="tap-address">{T.tapAddress}</Label>
        <Input id="tap-address" value={address} onChange={(e) => setAddress(e.target.value)} onKeyDown={enter} placeholder={networks} data-testid="tap-address" />
        <p className="text-xs text-muted-foreground">{networks !== "" ? T.tapAddressHelp(networks) : T.tapNoNetwork}</p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={close} data-testid="tap-cancel">
          キャンセル
        </Button>
        <Button onClick={done} disabled={iface.trim() === ""} data-testid="tap-confirm">
          つなぐ
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

export function TapDialog({ graph }: { graph: Graph | undefined }) {
  const tapping = useUiStore((s) => s.tapping);
  return (
    <Dialog open={tapping !== null && graph !== undefined} onOpenChange={(open) => !open && useUiStore.getState().setTapping(null)}>
      {tapping && graph && <Ask key={`${tapping.device}>${tapping.segment}`} tapping={tapping} graph={graph} />}
    </Dialog>
  );
}
