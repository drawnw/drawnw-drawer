import { describe, expect, it } from "vitest";
import { createCoreClient, type WorkerLike } from "./client";
import type { Request, Response } from "./protocol";

// A worker that answers asynchronously and in reverse order, to check responses are matched by id.
function fakeWorker(answer: (req: Request) => Response): WorkerLike {
  const queue: Request[] = [];
  const w: WorkerLike = {
    onmessage: null,
    postMessage(req) {
      queue.push(req);
      setTimeout(() => {
        const r = queue.pop();
        if (r) w.onmessage?.({ data: answer(r) } as MessageEvent<Response>);
      });
    },
  };
  return w;
}

describe("createCoreClient", () => {
  it("resolves each call with its own response", async () => {
    let n = 0;
    const client = createCoreClient(fakeWorker((r) => ({ id: r.id, ok: true, result: `v${r.id}-${n++}` })));
    const [a, b] = await Promise.all([client.call("version"), client.call("version")]);
    expect(a).toMatch(/^v0-/);
    expect(b).toMatch(/^v1-/);
  });

  it("rejects with the worker's error", async () => {
    const client = createCoreClient(fakeWorker((r) => ({ id: r.id, ok: false, error: "boom" })));
    await expect(client.call("version")).rejects.toThrow("boom");
  });
});
