import { useState } from "react";
import { finishLine } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type PendingLink, useUiStore } from "@/store/ui";

/** Asks for the interface names of the device ends of a new line. */
export function InterfaceDialog() {
  const pending = useUiStore((s) => s.pendingLink);
  const cancel = () => useUiStore.getState().setPendingLink(null);
  return (
    <Dialog open={pending !== null} onOpenChange={(open) => !open && cancel()}>
      {/* Remount per pending link so the fields start empty. */}
      {pending && <InterfaceForm key={JSON.stringify(pending)} pending={pending} onCancel={cancel} />}
    </Dialog>
  );
}

function InterfaceForm({ pending, onCancel }: { pending: PendingLink; onCancel: () => void }) {
  const devices = pending.ends.flatMap((e) => ("device" in e ? [e] : []));
  const [names, setNames] = useState(devices.map(() => ""));
  const ready = names.every((n) => n.trim() !== "");
  return (
    <DialogContent>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) finishLine(pending, names.map((n) => n.trim()));
        }}
      >
        <DialogHeader>
          <DialogTitle>インターフェース名</DialogTitle>
        </DialogHeader>
        {devices.map((d, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <Label htmlFor={`if-${i}`}>{d.device}</Label>
            <Input
              id={`if-${i}`}
              data-testid={`if-name-${i}`}
              list={`if-known-${i}`}
              autoFocus={i === 0}
              autoComplete="off"
              value={names[i]}
              onChange={(e) => setNames(names.map((n, j) => (j === i ? e.target.value : n)))}
            />
            <datalist id={`if-known-${i}`}>
              {d.known.map((k) => (
                <option key={k} value={k} />
              ))}
            </datalist>
          </div>
        ))}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            キャンセル
          </Button>
          <Button type="submit" disabled={!ready} data-testid="if-ok">
            つなぐ
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
