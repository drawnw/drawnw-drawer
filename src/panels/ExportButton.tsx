// Export: the drawnw file and every view, downloaded one by one or in one ZIP. No question is
// asked: the drawnw file keeps its comments (edits are made to its text, design.md §4.1).
import { Download, FileArchive } from "lucide-react";
import { T } from "@/app/text";
import { Button } from "@/components/ui/button";
import { useUiStore } from "@/store/ui";
import { save } from "@/usecase/command/files";
import { remoteElk } from "@/usecase/scene";

type How = "each" | "zip";

function write(how: How) {
  save(remoteElk, how).catch((e: Error) => useUiStore.getState().setNotice(`${T.exportFailed}: ${e.message}`));
}

export function ExportButton() {
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="sm" data-testid="export" onClick={() => write("each")}>
        <Download />
        {T.export}
      </Button>
      <Button variant="outline" size="sm" data-testid="export-zip" title={T.exportZipTitle} onClick={() => write("zip")}>
        <FileArchive />
        {T.exportZip}
      </Button>
    </div>
  );
}
