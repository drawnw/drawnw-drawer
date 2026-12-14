import { defineConfig, devices } from "@playwright/test";

// Runs against the production build, so the WASM is loaded the way GitHub Pages serves it.
export default defineConfig({
  testDir: "e2e",
  use: { baseURL: "http://localhost:4173", screenshot: "only-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run build && npm run preview -- --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
  },
});
