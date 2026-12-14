// Messages between the main thread and the core worker.
// The worker exposes a CoreApi; the client calls it by method name.

export interface CoreApi {
  version(): string;
}

export type Method = keyof CoreApi;

export interface Request<M extends Method = Method> {
  id: number;
  method: M;
  args: Parameters<CoreApi[M]>;
}

export type Response =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string };
