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
// The old layout code (layout/, diagram/, io/, store/, app/, panels/) is replaced later;
// until then, only the new files in those directories are checked.
const NEW_LAYOUT = ["src/layout/frames.ts", "src/layout/arrange.ts", "src/layout/coords.ts", "src/layout/layout.test.ts", "src/layout/remote.ts", "src/layout/elkWorker.ts"];
const NEW_IO = ["src/io/entries.ts"];
const NEW_STORE = ["src/store/workspace.ts", "src/store/session.ts", "src/store/workspace.test.ts"];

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
  ...(NEW_LAYOUT.length > 0 ? [forbid(NEW_LAYOUT, except(["layout", "shared"]), "layout/ uses shared/ only")] : []),
  forbid(NEW_IO, except(["io", "shared"]), "io/ uses shared/ only"),
  forbid(NEW_STORE, except(["store", "shared", "model"]), "store/ uses shared/ and model/ only"),
  forbid(["src/usecase/scene/**"], [...UI, "usecase/command", "command", "diagram", "io", "core"], "usecase/scene/ draws: it does not change the state, nor use commands"),
  forbid(["src/usecase/command/**"], UI, "usecase/ does not use the screen"),
  {
    // shadcn/ui components export variants next to components.
    files: ["src/components/ui/**"],
    rules: { "react-refresh/only-export-components": "off" },
  },
]);
