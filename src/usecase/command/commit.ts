// Changing the facts and the views: DocOps applied to the drawnw file's text, and to each view
// file's text, by drawnw-core, which keeps their comments (design.md §4.1); the values it reads
// back are drawn. Commands run one at a time: each makes its DocOps from the state the previous one
// left (`serial`).
import { coreClient } from "@/core/client";
import type { DocOp } from "@/model/docop";
import type { View } from "@/shared/view";
import { blankFile, viewOps } from "@/view/ops";
import { readView } from "@/view/read";
import { useUiStore } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";

let queue: Promise<unknown> = Promise.resolve();

/** `fn` run after every command started before it has finished. */
export function serial<A extends unknown[], R>(fn: (...args: A) => R | Promise<R>): (...args: A) => Promise<R> {
  return (...args) => {
    const run = queue.then(() => fn(...args));
    queue = run.catch(() => undefined);
    return run;
  };
}

/** Resolves when every command started so far has finished. */
export async function idle(): Promise<void> {
  await queue;
}

/**
 * `view` written to its file: what it says that its file does not, applied to the file's text by
 * drawnw-core and read back. The same view when its file already says it. `facts`: the drawnw
 * file's value, to name a "?" / "×" by its link. Throws if drawnw-core cannot apply the ops (a bug).
 */
export async function writeView(view: View, facts: unknown): Promise<View> {
  const ops = viewOps(view, facts);
  if (ops.length === 0 && view.file) return view;
  const file = view.file ?? blankFile(view.drawnwLayout);
  const r = await coreClient().call("applyEdits", file.text, [...ops], navigator.language);
  if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join(" / "));
  return readView(r.value, view.id, r.src);
}

/**
 * One step: `ops` applied to the facts, and the views changed by `views` (each written to its
 * file). Only within a command (`serial`). If drawnw-core cannot apply the ops (a bug: they are
 * made from the state as it is), nothing changes and the screen says why. Returns whether it changed.
 */
export async function commit(ops: readonly DocOp[], views?: (views: View[]) => View[]): Promise<boolean> {
  const ws = useWorkspace.getState();
  try {
    let facts: { text: string; value: unknown } | null = null;
    if (ops.length > 0) {
      const r = await coreClient().call("applyEdits", ws.text, [...ops], navigator.language);
      if (!r.ok) {
        console.error("applyEdits", ops, r.diagnostics);
        useUiStore.getState().setNotice(r.diagnostics.map((d) => d.message).join(" / "));
        return false;
      }
      facts = { text: r.src, value: r.value };
    }
    const next = views ? await Promise.all(views(ws.views).map((v) => writeView(v, facts?.value ?? ws.facts))) : undefined;
    if (facts || next) useWorkspace.getState().update(facts, next ? () => next : undefined);
    return true;
  } catch (e) {
    console.error("commit", ops, e);
    useUiStore.getState().setNotice(e instanceof Error ? e.message : String(e));
    return false;
  }
}
