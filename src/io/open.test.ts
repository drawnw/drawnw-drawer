import { expect, it } from "vitest";
import { baseName, fileRole } from "./open";

it("tells the files apart by extension", () => {
  expect(fileRole("network.yaml")).toBe("yaml");
  expect(fileRole("NET.YML")).toBe("yaml");
  expect(fileRole("network.drawnw-layout.json")).toBe("layout");
  expect(fileRole("x.json")).toBe("other");
  expect(baseName("network.yaml")).toBe("network");
  expect(baseName("network.drawnw-layout.json")).toBe("network");
});
