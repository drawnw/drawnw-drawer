// ELK in a worker, off the main thread: the app's Elk.
import type { ElkNode } from "elkjs/lib/elk-api";
import type { Elk } from "./frames";

interface Reply {
  id: number;
  ok: boolean;
  graph?: ElkNode;
  error?: string;
}

let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<number, { resolve(g: ElkNode): void; reject(e: Error): void }>();

export const remoteElk: Elk = {
  layout(graph) {
    if (!worker) {
      worker = new Worker(new URL("./elkWorker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<Reply>) => {
        const p = pending.get(e.data.id);
        if (!p) return;
        pending.delete(e.data.id);
        if (e.data.ok) p.resolve(e.data.graph!);
        else p.reject(new Error(e.data.error));
      };
    }
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker!.postMessage({ id, graph });
    });
  },
};
