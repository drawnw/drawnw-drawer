// Core worker: runs @drawnw/core (WASM) off the main thread.
import init, * as core from "@drawnw/core";
import type { CoreApi, Request, Response } from "./protocol";

const ready = init();

const api: CoreApi = {
  version: () => core.version(),
  parse: (src, lang) => core.parse(src, lang),
  check: (src, lang) => core.check(src, lang),
  applyEdits: (src, edits, lang) => core.applyEdits(src, edits, lang),
};

self.onmessage = async (e: MessageEvent<Request>) => {
  const { id, method, args } = e.data;
  let res: Response;
  try {
    await ready;
    const fn = api[method] as (...a: unknown[]) => unknown;
    res = { id, ok: true, result: fn(...args) };
  } catch (err) {
    res = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(res);
};
