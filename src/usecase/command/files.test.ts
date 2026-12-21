import { parse } from "@drawnw/core";
import ELK from "elkjs/lib/elk.bundled.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { unzip, zip } from "@/io/entries";
import { useSession } from "@/store/session";
import { isDirty, useWorkspace } from "@/store/workspace";
import { planOf } from "../scene";
import { filesToSave, losesComments, newWorkspace, openEntries, renameFile, stemOf } from "./files";
import { editView } from "./views";

const elk = new ELK();
const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../../../drawnw-core"), "crates/drawnw-check/tests/fixtures");
const text = readFileSync(join(FIXTURES, "valid/reference_example.yaml"), "utf8");
const core = async (t: string) => parse(t);
const ws = () => useWorkspace.getState();
const strip = <T extends { id: string; cells: unknown }>(vs: T[]) => vs.map((v) => ({ ...v, id: undefined, cells: undefined }));

beforeEach(() => newWorkspace());

describe("open", () => {
  it("opens a drawnw file alone with a view of everything", async () => {
    expect(await openEntries([{ path: "net.drawnw.yaml", text }], core)).toEqual([]);
    expect(ws().source?.name).toBe("net.drawnw.yaml");
    expect(ws().views).toHaveLength(1);
    expect(ws().views[0]).toMatchObject({ source: "net.drawnw.yaml", kind: "diagram", cells: [] });
    expect(useSession.getState().activeView).toBe(ws().views[0]!.id);
  });

  it("tells views by their content and joins them by source, by path in a ZIP", async () => {
    const view = (title: string, source: string) => `drawnwLayout: "0.1.0"\nsource: ${source}\nkind: diagram\ntitle: ${title}\n`;
    const problems = await openEntries(
      [
        { path: "views/a.yaml", text: view("A", "../net/n.yaml") },
        { path: "net/n.yaml", text },
        { path: "views/b.yaml", text: view("B", "n.yaml") },
        { path: "other.yaml", text },
      ],
      core,
    );
    expect(ws().views.map((v) => v.title)).toEqual(["A"]);
    expect(problems).toEqual([
      { path: "other.yaml", reason: "extra" },
      { path: "views/b.yaml", reason: "noSource" },
    ]);
  });

  it("adds views of the drawnw file open", async () => {
    await openEntries([{ path: "n.yaml", text }], core);
    await openEntries([{ path: "n.v.drawnw-layout.yaml", text: 'drawnwLayout: "0.1.0"\nsource: n.yaml\nkind: diagram\ntitle: V\n' }], core);
    expect(ws().views.map((v) => v.title)).toEqual(["サンプル社ネットワーク", "V"]);
  });

  it("reports a file that does not parse", async () => {
    const problems = await openEntries([{ path: "bad.yaml", text: "a: [" }], core);
    expect(problems).toMatchObject([{ path: "bad.yaml", reason: "unreadable" }]);
  });
});

describe("save", () => {
  it("names the files after the drawnw file and the titles", async () => {
    await openEntries([{ path: "net.drawnw.yaml", text }], core);
    editView(ws().views[0]!.id, { title: "a/b" });
    const files = await filesToSave(elk);
    expect(files.map((f) => f.path)).toEqual(["net.drawnw.yaml", "net.a_b.drawnw-layout.yaml"]);
    expect(stemOf("x.yml")).toBe("x");
  });

  it("writes no cell for the frame of devices without an area, and takes an area \"?\" for an area", async () => {
    const facts = { drawnw: "0.2.1", network: { id: "n" }, areas: [{ id: "?" }], devices: [{ id: "d1", area: "?" }, { id: "d2" }] };
    const yaml = `drawnw: "0.2.1"\nnetwork: { id: n }\nareas:\n  - id: "?"\ndevices:\n  - { id: d1, area: "?" }\n  - { id: d2 }\n`;
    expect(await openEntries([{ path: "n.yaml", text: yaml }], core)).toEqual([]);
    expect(ws().facts).toEqual(facts);
    const view = (await filesToSave(elk))[1]!.text;
    expect(view).toContain('{ area: "?", row: 0, column: 0 }');
    expect(view.match(/area: /g)).toHaveLength(1);
    const plan = await planOf(elk, ws().facts, ws().views[0]!);
    expect(plan.board.items.find((i) => i.key === "device:d1")!.frame).toBe("area:?");
  });

  it("writes under the name the drawnw file is renamed to, the views naming it", async () => {
    await openEntries([{ path: "net.drawnw.yaml", text }], core);
    expect(isDirty(ws())).toBe(false);
    expect(renameFile("  ")).toBe(false);
    expect(renameFile("tokyo/office")).toBe(true);
    expect(ws().fileName).toBe("tokyo_office.drawnw.yaml");
    expect(isDirty(ws())).toBe(true);
    renameFile("hq.yml");
    const files = await filesToSave(elk);
    expect(files.map((f) => f.path)).toEqual(["hq.yml", "hq.サンプル社ネットワーク.drawnw-layout.yaml"]);
    expect(files[0]!.text).toBe(text);
    expect(files[1]!.text).toContain("source: hq.yml");
    // Opened again from those files, the view goes with the drawnw file.
    expect(await openEntries(files, core)).toEqual([]);
    expect(ws().fileName).toBe("hq.yml");
    expect(ws().views).toHaveLength(1);
  });

  it("writes the drawnw file as opened while unchanged", async () => {
    await openEntries([{ path: "n.yaml", text }], core);
    expect((await filesToSave(elk))[0]!.text).toBe(text);
    expect(losesComments()).toBe(false);
  });

  it("opens what it saved as it was, every cell written, in a ZIP too", async () => {
    await openEntries([{ path: "n.yaml", text }], core);
    editView(ws().views[0]!.id, { show: { exclude: { areas: ["br01"] } } });
    const facts = ws().facts;
    const views = strip(ws().views);
    const before = await planOf(elk, facts, ws().views[0]!);
    const files = await filesToSave(elk);
    expect(files[1]!.text).toContain("hq-rt01");

    await openEntries(unzip(zip(files)), core);
    expect(ws().facts).toEqual(facts);
    expect(strip(ws().views)).toEqual(views);
    const after = await planOf(elk, ws().facts, ws().views[0]!);
    expect(after.auto).toEqual([]);
    for (const k of before.items) expect(after.grid[k], k).toEqual(before.grid[k]);
    // Elements not drawn keep no cell they never had, and saving again writes the same.
    expect((await filesToSave(elk)).map((f) => f.text)).toEqual(files.map((f) => f.text));
  });
});
