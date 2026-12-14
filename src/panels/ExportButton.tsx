// Export: downloads the YAML and the layout file. Asks first only when the
// opened file's comments would be lost.
import { Download } from "lucide-react";
import { useState } from "react";
import { T } from "@/app/text";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { downloadAll, losesComments } from "@/io/export";
import { useDocumentStore } from "@/store/document";

export function ExportButton() {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        data-testid="export"
        onClick={() => (losesComments(useDocumentStore.getState()) ? setConfirming(true) : downloadAll())}
      >
        <Download />
        {T.export}
      </Button>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{T.commentsLostTitle}</DialogTitle>
            <DialogDescription>{T.commentsLost}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)} data-testid="export-cancel">
              キャンセル
            </Button>
            <Button
              onClick={() => {
                setConfirming(false);
                downloadAll();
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
