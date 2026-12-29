// Calls the core worker. Each call returns a promise resolved by the worker's response.
import type { CoreApi, Method, Request, Response } from "./protocol";

export interface WorkerLike {
  postMessage(message: Request): void;
  onmessage: ((e: MessageEvent<Response>) => void) | null;
}

export interface CoreClient {
  call<M extends Method>(method: M, ...args: Parameters<CoreApi[M]>): Promise<ReturnType<CoreApi[M]>>;
}

export function createCoreClient(worker: WorkerLike): CoreClient {
  let nextId = 0;
  const pending = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>();
  worker.onmessage = (e) => {
    const res = e.data;
    const p = pending.get(res.id);
    if (!p) return;
    pending.delete(res.id);
    if (res.ok) p.resolve(res.result);
    else p.reject(new Error(res.error));
  };
  return {
    call(method, ...args) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
        worker.postMessage({ id, method, args });
      });
    },
  };
}

let shared: CoreClient | undefined;

/**
 * The app-wide client, backed by one core worker started on first use. Where there are no
 * workers (unit tests under Node.js), @drawnw/core runs in the same thread (its Node.js build needs no init).
 */
export function coreClient(): CoreClient {
  shared ??=
    typeof Worker === "undefined"
      ? inProcess()
      : createCoreClient(new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike);
  return shared;
}

function inProcess(): CoreClient {
  const core = import("@drawnw/core");
  return {
    async call(method, ...args) {
      const c = await core;
      const api: CoreApi = {
        version: () => c.version(),
        parse: (src, lang) => c.parse(src, lang),
        check: (src, lang) => c.check(src, lang),
        applyEdits: (src, edits, lang) => c.applyEdits(src, edits, lang),
      };
      return (api[method] as (...a: unknown[]) => never)(...args);
    },
  };
}
