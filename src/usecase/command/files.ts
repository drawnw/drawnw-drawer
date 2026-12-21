// Opening and saving: the drawnw file and its views, as separate files or in a ZIP.
import { parse as parseYaml } from "yaml";
import type { ParseResult } from "@drawnw/core";
import type { Key } from "@/shared/board";
import type { View } from "@/shared/view";
import { toYaml } from "@/core/yaml";
import { coreClient } from "@/core/client";
import { downloadEach, downloadZip, type Entry, readFiles } from "@/io/entries";
import type { Elk } from "@/layout/frames";
import { emptyDocument, isObject, labelOf, str } from "@/model/draft";
import { isViewValue, newView, readView } from "@/view/read";
import { writeView } from "@/view/write";
import { looseOf, useSession } from "@/store/session";
import { factsUnchanged, type Source, useWorkspace, type WorkspaceState } from "@/store/workspace";
import { planOf } from "../scene";
import { isLooseKey } from "./cells";
import { nextViewId } from "./views";

/** How long the name part of a drawnw file's name may be, in UTF-8 bytes (view files add their title to it). */
const NAME_BYTES = 100;

/** A name as a part of a file name: characters file names cannot have become `_`. */
// eslint-disable-next-line no-control-regex
const safe = (title: string) => title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "_";

/** `text` cut to at most `bytes` UTF-8 bytes, at a character's end. */
function cut(text: string, bytes: number): string {
  const encoder = new TextEncoder();
  let out = "";
  for (const ch of text) {
    if (encoder.encode(out + ch).length > bytes) break;
    out += ch;
  }
  return out;
}

/**
 * The drawnw file's name: always from the network's `name` (else its `id`, else
 * "network"), whatever the file opened was called. Characters file names cannot have become `_`;
 * the name is cut to NAME_BYTES.
 */
export function fileNameOf(facts: unknown): string {
  const network = isObject(facts) ? facts.network : undefined;
  return `${cut(safe(labelOf(network) ?? "network"), NAME_BYTES).trim() || "network"}.drawnw.yaml`;
}

/** Why a file was not used. */
export type Problem =
  | { path: string; reason: "unreadable"; message: string }
  | { path: string; reason: "extra" } // a second drawnw file: one is opened at a time
  | { path: string; reason: "noSource" }; // a view whose drawnw file is not there

const baseOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const dirOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

/** `path` with `.` and `..` resolved. */
function normal(path: string): string {
  const out: string[] = [];
  for (const p of path.split("/")) {
    if (p === "" || p === ".") continue;
    if (p === "..") out.pop();
    else out.push(p);
  }
  return out.join("/");
}

/** The view's `source` names this drawnw file: relative to the view's own path (in a ZIP; else just the name). */
const sourceIs = (viewPath: string, source: string, factsPath: string) => normal(dirOf(viewPath) + source) === normal(factsPath);

/** The title of the view made for a drawnw file opened without one: the network's name. */
function defaultTitle(facts: unknown): string {
  const n = isObject(facts) && isObject(facts.network) ? facts.network : {};
  return str(n.name) ?? str(n.id) ?? "network";
}

/**
 * Opens files: a file with `drawnwLayout` at the top is a view, else a drawnw file
 * (parsed by `parse`). Views go with the drawnw file their `source` names; views opened without a
 * drawnw file go with the one open, when it is the one they name. A drawnw file opened without
 * views gets a view of everything. Returns the files not used.
 */
export async function openEntries(entries: readonly Entry[], parse: (text: string) => Promise<ParseResult>): Promise<Problem[]> {
  const problems: Problem[] = [];
  const views: { path: string; value: unknown }[] = [];
  let facts: { path: string; text: string; result: ParseResult } | undefined;

  for (const e of entries) {
    let value: unknown;
    try {
      value = parseYaml(e.text);
    } catch {
      value = undefined;
    }
    if (isViewValue(value)) {
      views.push({ path: e.path, value });
      continue;
    }
    if (facts) {
      problems.push({ path: e.path, reason: "extra" });
      continue;
    }
    const result = await parse(e.text);
    if (!result.ok) {
      const d = result.diagnostics[0];
      problems.push({ path: e.path, reason: "unreadable", message: d ? `${d.span ? `${d.span.start.line}: ` : ""}${d.message}` : "" });
      continue;
    }
    facts = { path: e.path, text: e.text, result };
  }

  const ws = useWorkspace.getState();
  const session = useSession.getState();
  if (!facts) {
    // Views of the drawnw file open.
    // Named by the name as opened, or as changed.
    const names = [ws.source?.name, fileNameOf(ws.facts)].filter((n): n is string => n !== undefined);
    const added: View[] = [];
    for (const v of views) {
      const source = str((v.value as Record<string, unknown>).source) ?? "";
      if (names.some((n) => sourceIs(v.path, source, n))) added.push(readView(v.value, nextViewId([...ws.views, ...added])));
      else problems.push({ path: v.path, reason: "noSource" });
    }
    if (added.length > 0) {
      ws.change([], (vs) => [...vs, ...added]);
      session.setActiveView(added[0]!.id);
    }
    return problems;
  }

  const opened: View[] = [];
  for (const v of views) {
    if (sourceIs(v.path, str((v.value as Record<string, unknown>).source) ?? "", facts.path)) opened.push(readView(v.value, nextViewId(opened)));
    else problems.push({ path: v.path, reason: "noSource" });
  }
  const name = baseOf(facts.path);
  const value = facts.result.value;
  if (opened.length === 0) opened.push(newView(nextViewId([]), name, defaultTitle(value)));
  const source: Source = { name, text: facts.text, value, hasComments: facts.result.hasComments };
  ws.reset(value, source, opened);
  session.clear();
  session.setActiveView(opened[0]!.id);
  return problems;
}

/** Opens files chosen or dropped (ZIPs too), parsing drawnw files in the core worker. */
export async function openFiles(files: readonly File[]): Promise<Problem[]> {
  return openEntries(await readFiles(files), (text) => coreClient().call("parse", text, navigator.language));
}

/**
 * The drawnw file's text as it would be written: the file opened while its content is unchanged
 * (so comments and formatting survive), else written from the facts.
 */
export function factsText(s: Pick<WorkspaceState, "facts" | "source">): string {
  return s.source && factsUnchanged(s) ? s.source.text : toYaml(s.facts);
}

/** Starts a new drawnw file, with a view of everything. */
export function newWorkspace(): void {
  const facts = emptyDocument();
  const view = newView(nextViewId([]), fileNameOf(facts), defaultTitle(facts));
  useWorkspace.getState().reset(facts, null, [view]);
  const session = useSession.getState();
  session.clear();
  session.setActiveView(view.id);
}

/** Writing will lose the comments of the drawnw file opened. */
export function losesComments(): boolean {
  const s = useWorkspace.getState();
  return s.source !== null && s.source.hasComments && !factsUnchanged(s);
}

/** The drawnw file's name without `.drawnw.yaml` / `.yaml` / `.yml`. */
export const stemOf = (name: string) => name.replace(/(\.drawnw)?\.ya?ml$/i, "");

/** A view's file as it would be written. */
export interface ViewFile extends Entry {
  /** The view's id. */
  view: string;
}

/**
 * The view files to write: every view, with the cell of every element (frames
 * arranged automatically too). Cells of elements not drawn are kept; those of elements no longer
 * there are dropped. Named `<drawnw file>.<title>.drawnw-layout.yaml`.
 */
export async function viewFiles(elk: Elk): Promise<ViewFile[]> {
  const s = useWorkspace.getState();
  const session = useSession.getState();
  const name = fileNameOf(s.facts);
  const stem = stemOf(name);
  const out: ViewFile[] = [];
  const used = new Set([name]);
  for (const view of s.views) {
    const plan = await planOf(elk, s.facts, view, looseOf(session, view.id));
    const had = new Map(view.cells.map((c) => [c.key, c.cell]));
    const cells = plan.board.items.flatMap(({ key }: { key: Key }) => {
      if (isLooseKey(key)) return [];
      const cell = plan.grid[key] ?? had.get(key);
      return cell ? [{ key, cell }] : [];
    });
    let path = `${stem}.${safe(view.title)}.drawnw-layout.yaml`;
    for (let n = 2; used.has(path); n++) path = `${stem}.${safe(view.title)} ${n}.drawnw-layout.yaml`;
    used.add(path);
    out.push({ view: view.id, path, text: writeView({ ...view, source: name, cells }, s.facts) });
  }
  return out;
}

/**
 * The files to write: the drawnw file (as opened while its content is unchanged)
 * and every view (`viewFiles`).
 */
export async function filesToSave(elk: Elk): Promise<Entry[]> {
  const s = useWorkspace.getState();
  const views = await viewFiles(elk);
  return [{ path: fileNameOf(s.facts), text: factsText(s) }, ...views.map(({ path, text }) => ({ path, text }))];
}

/** Saves: each file downloaded in turn, or all in one ZIP. No question is asked. */
export async function save(elk: Elk, how: "each" | "zip"): Promise<void> {
  const files = await filesToSave(elk);
  if (how === "zip") downloadZip(`${stemOf(files[0]!.path)}.zip`, files);
  else downloadEach(files);
  useWorkspace.getState().markSaved();
}
