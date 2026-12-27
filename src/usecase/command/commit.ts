// Changing the facts: DocOps applied to the drawnw file's text by drawnw-core, which keeps its
// comments (design.md §4.1), and the value it reads back drawn. Commands run one at a time: each
// makes its DocOps from the facts the previous one left (`serial`).
import { coreClient } from "@/core/client";
import type { DocOp } from "@/model/docop";
import type { View } from "@/shared/view";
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
 * One step: `ops` applied to the facts, and the views changed by `views`. Only within a
 * command (`serial`). If drawnw-core cannot apply the ops (a bug: they are made from the
 * facts as they are), nothing changes and the screen says why. Returns whether it changed.
 */
export async function commit(ops: readonly DocOp[], views?: (views: View[]) => View[]): Promise<boolean> {
  const ws = useWorkspace.getState();
  if (ops.length === 0) {
    if (views) ws.update(null, views);
    return true;
  }
  try {
    const r = await coreClient().call("applyEdits", ws.text, [...ops], navigator.language);
    if (!r.ok) {
      console.error("applyEdits", ops, r.diagnostics);
      useUiStore.getState().setNotice(r.diagnostics.map((d) => d.message).join(" / "));
      return false;
    }
    useWorkspace.getState().update({ text: r.src, value: r.value }, views);
    return true;
  } catch (e) {
    console.error("applyEdits", ops, e);
    useUiStore.getState().setNotice(e instanceof Error ? e.message : String(e));
    return false;
  }
}
