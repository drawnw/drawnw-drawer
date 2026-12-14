import { useEffect, useState } from "react";
import { coreClient } from "@/core/client";

export function App() {
  const [coreVersion, setCoreVersion] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    coreClient()
      .call("version")
      .then(setCoreVersion, (e: Error) => setError(e.message));
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 bg-background text-foreground">
      <h1 className="text-2xl font-semibold">drawnw drawer</h1>
      <p className="text-sm text-muted-foreground" data-testid="core-version">
        {error ? `drawnw-core を読み込めません: ${error}` : coreVersion ? `drawnw-core ${coreVersion}` : "drawnw-core を読み込み中…"}
      </p>
    </main>
  );
}
