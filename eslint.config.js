import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

// Layers: what each may not import. A lower layer does not import another one.
const DIRS = ["app", "panels", "components", "lib", "usecase", "kinds", "view", "placement", "layout", "diagram", "io", "core", "store", "shared", "model"];
const UI = ["app", "panels", "components", "lib"];
const except = (allowed) => DIRS.filter((d) => !allowed.includes(d));
/** Forbids imports of the given directories, by `@/dir` or by a relative path. */
function forbid(files, dirs, why) {
  return {
    files,
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ regex: `^(@/|(\\.\\./)+)(${dirs.join("|")})(/|$)`, message: why }] }],
    },
  };
}
/** Lower layers that the screen reaches only through usecase/. */
const BELOW = ["kinds", "view", "placement", "layout", "io", "core"];

export default defineConfig([
  globalIgnores(["dist", "test-results", "playwright-report"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat["recommended-latest"],
      reactRefresh.configs.vite,
    ],
    languageOptions: { globals: { ...globals.browser } },
  },
  forbid(["src/shared/**"], except(["shared", "model"]), "shared/ holds types only, on model/ at most"),
  ...["kinds", "view", "placement"].map((d) => forbid([`src/${d}/**`], except([d, "shared", "model"]), "A lower layer uses shared/ and model/ only")),
  forbid(["src/core/**"], except(["core", "shared"]), "core/ uses shared/ only"),
  forbid(["src/layout/**"], except(["layout", "shared"]), "layout/ uses shared/ only"),
  forbid(["src/io/**"], except(["io", "shared", "model"]), "io/ uses shared/ and model/ only"),
  forbid(["src/store/**"], except(["store", "shared", "model"]), "store/ uses shared/ and model/ only"),
  forbid(["src/diagram/**"], [...BELOW, "usecase"], "diagram/ turns a scene into React Flow nodes: it does not lay out nor change the state"),
  forbid(["src/app/**", "src/panels/**"], BELOW, "The screen uses the lower layers through usecase/"),
  forbid(["src/usecase/scene/**"], [...UI, "usecase/command", "command", "diagram", "io", "core"], "usecase/scene/ draws: it does not change the state, nor use commands"),
  forbid(["src/usecase/command/**"], UI, "usecase/ does not use the screen"),
  {
    // shadcn/ui components export variants next to components.
    files: ["src/components/ui/**"],
    rules: { "react-refresh/only-export-components": "off" },
  },
]);
