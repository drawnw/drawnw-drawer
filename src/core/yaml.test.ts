import { parse } from "@drawnw/core";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { toYaml } from "./yaml";

// drawnw-core's test files (a sibling checkout; CI checks it out next to this repository).
const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../../drawnw-core"), "crates/drawnw-check/tests/fixtures");

function fixtures(dir: string): [string, string][] {
  return readdirSync(join(FIXTURES, dir))
    .filter((f) => f.endsWith(".yaml"))
    .map((f) => [`${dir}/${f}`, readFileSync(join(FIXTURES, dir, f), "utf8")]);
}

function roundTrip(src: string) {
  const first = parse(src);
  if (!first.ok) return undefined;
  const text = toYaml(first.value);
  const second = parse(text);
  expect(second.diagnostics).toEqual([]);
  expect(second.value).toEqual(first.value);
  return text;
}

describe("toYaml keeps the value (parse → toYaml → parse)", () => {
  const all = [...fixtures("valid"), ...fixtures("invalid"), ...fixtures("warning")];
  it("has test files", () => expect(all.length).toBeGreaterThan(40));
  it.each(all)("%s", (_, src) => {
    roundTrip(src);
  });

  it("quotes strings that would read as something else", () => {
    const value = {
      strings: ["0.1", "1e3", "0x1F", "true", "null", "~", "", " lead", "trail ", "a: b", "#x", "x #y", "- a", "[a]", "{a}", "*a", "&a", "!a", "%a", "@a", "`a", "|", ">", "'", '"', "a\nb", "a\tb", "é", "日本語", "yes", "no", "on", "1_000", "+1", ".5", ".inf", "-.inf", ".nan"],
      numbers: [0, -1, 1.5, 1e21, Number.MAX_SAFE_INTEGER],
      other: [true, false, null],
      nested: { "key with space": { "0": 1, "": "empty key" } },
    };
    const text = toYaml(value);
    expect(parse(text).value).toEqual(value);
  });
});

describe("toYaml layout", () => {
  it("restores the conventional key order and writes endpoints inline", () => {
    const src = readFileSync(join(FIXTURES, "valid/reference_example.yaml"), "utf8");
    const text = roundTrip(src)!;
    expect(text).toMatchSnapshot();
    expect(text.split("\n").filter((l) => /^[a-z]/.test(l))).toEqual([
      'drawnw: "0.2.1"',
      "network:",
      "areas:",
      "devices:",
      "clouds:",
      "circuits:",
      "links:",
      "segments:",
    ]);
  });

  it("puts unknown keys after the known ones", () => {
    expect(toYaml({ zz: 1, drawnw: "0.2.1", aa: 2, network: { x: 1, name: "n", id: "i" } })).toBe(
      'drawnw: "0.2.1"\nnetwork:\n  id: i\n  name: n\n  x: 1\nzz: 1\naa: 2\n',
    );
  });
});
