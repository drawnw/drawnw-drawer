/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  // GitHub Pages serves the site under /<repository>/.
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  // Pre-bundling would move the wasm-bindgen module away from its .wasm file
  // (it locates the .wasm with `new URL(..., import.meta.url)`).
  optimizeDeps: { exclude: ["@drawnw/core"] },
  worker: { format: "es" },
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
