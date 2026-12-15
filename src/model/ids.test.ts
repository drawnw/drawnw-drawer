import { expect, it } from "vitest";
import { nextId, nextInterface } from "./ids";

it("picks the smallest free number, across all collections", () => {
  const doc = { sites: [{ id: "router-1" }], devices: [{ id: "router-3" }, { id: 5 }] };
  expect(nextId(doc, "router")).toBe("router-2");
  expect(nextId(doc, "site")).toBe("site-1");
  expect(nextId({}, "cloud")).toBe("cloud-1");
});

it("picks a free provisional interface name on the device", () => {
  const doc = {
    devices: [{ id: "r", interfaces: [{ name: "if-1" }] }, { id: "s", interfaces: [{ name: "if-2" }] }],
    links: [{ endpoints: [{ device: "r", interface: "if-2" }, { unknown: true }] }],
  };
  expect(nextInterface(doc, "r")).toBe("if-3");
  expect(nextInterface(doc, "r", ["if-3"])).toBe("if-4");
  expect(nextInterface(doc, "s")).toBe("if-1");
});
