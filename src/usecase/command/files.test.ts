import { parse } from "@drawnw/core";
import ELK from "elkjs/lib/elk.bundled.js";
import { memberships as coreMemberships, taps as coreTaps } from "@drawnw/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { unzip, zip } from "@/io/entries";
import { useSession } from "@/store/session";
import { undoStep, useWorkspace } from "@/store/workspace";
import { setField } from "@/model/ops";
import { planOf } from "../scene";
import { changeFacts } from "./edit";
import { fileNameOf, filesToSave, newWorkspace, openEntries, stemOf } from "./files";
import { editView } from "./views";

const elk = new ELK();
// What drawnw-core reads from the addresses, in this thread (the app asks its worker).
const taps = async (facts: unknown) => ({ memberships: coreMemberships(facts), taps: coreTaps(facts) });
const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../../../drawnw-core"), "crates/drawnw-check/tests/fixtures");
const text = readFileSync(join(FIXTURES, "valid/reference_example.yaml"), "utf8");
const core = async (t: string) => parse(t);
const ws = () => useWorkspace.getState();
// Views as they are kept (their ids are not saved; their source is the name written under; their files are as written).
const strip = <T extends { id: string; cells: unknown; source: string }>(vs: T[]) => vs.map((v) => ({ ...v, id: undefined, cells: undefined, source: undefined, file: undefined }));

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
    const view = (title: string, source: string) => `drawnwLayout: "0.4.0"\nsource: ${source}\nkind: diagram\ntitle: ${title}\n`;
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
    await openEntries([{ path: "n.v.drawnw-layout.yaml", text: 'drawnwLayout: "0.4.0"\nsource: n.yaml\nkind: diagram\ntitle: V\n' }], core);
    expect(ws().views.map((v) => v.title)).toEqual(["サンプル社ネットワーク", "V"]);
  });

  it("reports a file that does not parse", async () => {
    const problems = await openEntries([{ path: "bad.yaml", text: "a: [" }], core);
    expect(problems).toMatchObject([{ path: "bad.yaml", reason: "unreadable" }]);
  });
});

describe("save", () => {
  it("names the view files after the drawnw file and the titles", async () => {
    await openEntries([{ path: "net.drawnw.yaml", text }], core);
    editView(ws().views[0]!.id, { title: "a/b" });
    const files = await filesToSave(elk);
    expect(files.map((f) => f.path)).toEqual(["サンプル社ネットワーク.drawnw.yaml", "サンプル社ネットワーク.a_b.drawnw-layout.yaml"]);
    expect(stemOf("x.yml")).toBe("x");
  });

  it("writes no cell for the frame of devices without an area, and takes an area \"?\" for an area", async () => {
    const facts = { drawnw: "0.4.0", network: { id: "n" }, areas: [{ id: "?" }], devices: [{ id: "d1", area: "?" }, { id: "d2" }] };
    const yaml = `drawnw: "0.4.0"\nnetwork: { id: n }\nareas:\n  - id: "?"\ndevices:\n  - { id: d1, area: "?" }\n  - { id: d2 }\n`;
    expect(await openEntries([{ path: "n.yaml", text: yaml }], core)).toEqual([]);
    expect(ws().facts).toEqual(facts);
    const view = (await filesToSave(elk))[1]!.text;
    expect(view).toContain('{ area: "?", row: 0, column: 0 }');
    expect(view.match(/area: /g)).toHaveLength(1);
    const plan = await planOf(elk, taps, ws().facts, ws().views[0]!);
    expect(plan.board.items.find((i) => i.key === "device:d1")!.frame).toBe("area:?");
  });

  it("names the drawnw file after the network's name, else its id", () => {
    const named = (network: unknown) => fileNameOf({ network });
    expect(named({ id: "n", name: "サンプル社 ネットワーク" })).toBe("サンプル社 ネットワーク.drawnw.yaml");
    expect(named({ id: "tokyo" })).toBe("tokyo.drawnw.yaml");
    expect(named({})).toBe("network.drawnw.yaml");
    expect(named({ name: "a/b: c?" })).toBe("a_b_ c_.drawnw.yaml");
    // Cut at 100 bytes, at a character's end.
    const long = named({ name: "あ".repeat(50) });
    expect(new TextEncoder().encode(long.replace(/\.drawnw\.yaml$/, "")).length).toBe(99);
  });

  it("writes under the network's name whatever the file opened was called, the views naming it; renaming follows the name", async () => {
    await openEntries([{ path: "net.drawnw.yaml", text }], core);
    let files = await filesToSave(elk);
    expect(files.map((f) => f.path)).toEqual(["サンプル社ネットワーク.drawnw.yaml", "サンプル社ネットワーク.サンプル社ネットワーク.drawnw-layout.yaml"]);
    expect(files[0]!.text).toBe(text);
    expect(files[1]!.text).toContain("source: サンプル社ネットワーク.drawnw.yaml");
    // Opened again from those files, the view goes with the drawnw file.
    expect(await openEntries(files, core)).toEqual([]);
    expect(ws().views).toHaveLength(1);

    await changeFacts(setField(ws().facts, ["network", "name"], "東京"));
    files = await filesToSave(elk);
    expect(files[0]!.path).toBe("東京.drawnw.yaml");
    expect(files[1]!.text).toContain("source: 東京.drawnw.yaml");
    undoStep();
    expect((await filesToSave(elk))[0]!.path).toBe("サンプル社ネットワーク.drawnw.yaml");
  });

  it("writes the drawnw file as opened while unchanged", async () => {
    await openEntries([{ path: "n.yaml", text }], core);
    expect((await filesToSave(elk))[0]!.text).toBe(text);
  });

  it("keeps the comments of the drawnw file when its content changes", async () => {
    const commented = text.replace("devices:\n", "# 機器の一覧\ndevices:\n");
    await openEntries([{ path: "n.yaml", text: commented }], core);
    await changeFacts(setField(ws().facts, ["network", "name"], "東京"));
    const written = (await filesToSave(elk))[0]!.text;
    expect(written).toContain("# 機器の一覧\ndevices:\n");
    expect(written).toBe(commented.replace("name: サンプル社ネットワーク", "name: 東京"));
  });

  it("opens what it saved as it was, every cell written, in a ZIP too", async () => {
    await openEntries([{ path: "n.yaml", text }], core);
    editView(ws().views[0]!.id, { show: { exclude: { areas: ["br01"] } } });
    const facts = ws().facts;
    const views = strip(ws().views);
    const before = await planOf(elk, taps, facts, ws().views[0]!);
    const files = await filesToSave(elk);
    expect(files[1]!.text).toContain("hq-rt01");

    await openEntries(unzip(zip(files)), core);
    expect(ws().facts).toEqual(facts);
    expect(strip(ws().views)).toEqual(views);
    const after = await planOf(elk, taps, ws().facts, ws().views[0]!);
    expect(after.auto).toEqual([]);
    for (const k of before.items) expect(after.grid[k], k).toEqual(before.grid[k]);
    // Elements not drawn keep no cell they never had, and saving again writes the same.
    expect((await filesToSave(elk)).map((f) => f.text)).toEqual(files.map((f) => f.text));
  });
});
