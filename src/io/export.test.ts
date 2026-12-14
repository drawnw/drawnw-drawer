import { describe, expect, it } from "vitest";
import { emptyHints } from "@/layout/hints";
import { currentYaml, exportFiles, losesComments } from "./export";

const value = { drawnw: "0.1", network: { name: "n" } };
const text = '# comment\ndrawnw: "0.1"\nnetwork: { name: n }\n';
const source = { name: "net", text, value, hasComments: true };

describe("export", () => {
  it("writes the opened text while the content is unchanged", () => {
    expect(currentYaml({ document: { ...value }, source })).toBe(text);
    expect(losesComments({ document: value, source })).toBe(false);
  });

  it("writes generated YAML, and warns about comments, once the content changed", () => {
    const changed = { ...value, network: { name: "m" } };
    expect(currentYaml({ document: changed, source })).toBe('drawnw: "0.1"\nnetwork:\n  name: m\n');
    expect(losesComments({ document: changed, source })).toBe(true);
    expect(losesComments({ document: changed, source: { ...source, hasComments: false } })).toBe(false);
  });

  it("names the files after the opened file, or network", () => {
    expect(exportFiles({ document: value, source, layout: emptyHints() }).map((f) => f.name)).toEqual([
      "net.yaml",
      "net.drawnw-layout.json",
    ]);
    expect(exportFiles({ document: value, source: null, layout: emptyHints() }).map((f) => f.name)).toEqual([
      "network.yaml",
      "network.drawnw-layout.json",
    ]);
  });
});
