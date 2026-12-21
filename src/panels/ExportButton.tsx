// Export: the drawnw file and every view, downloaded one by one or in one ZIP.
// Asks first only when the opened file's comments would be lost.
import { Download, FileArchive } from "lucide-react";
import { useState } from "react";
import { T } from "@/app/text";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUiStore } from "@/store/ui";
import { losesComments, save } from "@/usecase/command/files";
import { remoteElk } from "@/usecase/scene";

type How = "each" | "zip";

function write(how: How) {
  save(remoteElk, how).catch((e: Error) => useUiStore.getState().setNotice(`${T.exportFailed}: ${e.message}`));
}

export function ExportButton() {
  const [confirming, setConfirming] = useState<How | null>(null);
  const start = (how: How) => (losesComments() ? setConfirming(how) : write(how));
  return (
    <>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" data-testid="export" onClick={() => start("each")}>
          <Download />
          {T.export}
        </Button>
        <Button variant="outline" size="sm" data-testid="export-zip" title={T.exportZipTitle} onClick={() => start("zip")}>
          <FileArchive />
          {T.exportZip}
        </Button>
      </div>
      <Dialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{T.commentsLostTitle}</DialogTitle>
            <DialogDescription>{T.commentsLost}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(null)} data-testid="export-cancel">
              キャンセル
            </Button>
            <Button
              onClick={() => {
                if (confirming) write(confirming);
                setConfirming(null);
              }}
              data-testid="export-confirm"
            >
              書き出す
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
