// Asks which interface a line drawn from a device to a bus (kind bus) puts in the segment: one of
// the device's interfaces not in it yet, or a new one.
import { useState } from "react";
import { T } from "@/app/text";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Graph } from "@/shared/drawing";
import { type Tapping, useUiStore } from "@/store/ui";
import { drawTap } from "@/usecase/command/edit";
import { remoteElk } from "@/usecase/scene";

function Ask({ tapping, graph }: { tapping: Tapping; graph: Graph }) {
  const [iface, setIface] = useState(tapping.interfaces[0] ?? tapping.fresh);
  const close = () => useUiStore.getState().setTapping(null);
  const label = (key: string) => {
    const n = graph.nodes.find((x) => x.key === key);
    return n && "label" in n ? n.label : key;
  };
  const done = () => {
    const id = iface.trim();
    if (id === "") return;
    close();
    void drawTap(remoteElk, graph, tapping.device, id, tapping.segment);
  };
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{T.tapTitle}</DialogTitle>
        <DialogDescription>{T.tapDescription(label(tapping.device), label(tapping.segment))}</DialogDescription>
      </DialogHeader>
      <Input
        autoFocus
        aria-label={T.tapInterface}
        list="tap-interfaces"
        value={iface}
        onChange={(e) => setIface(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && done()}
        data-testid="tap-interface"
      />
      <datalist id="tap-interfaces">
        {tapping.interfaces.map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>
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
