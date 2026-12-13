import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The example imports the package by name, as a reader does: point it at its source, so it runs
  // without a build.
  resolve: {
    alias: [
      {
        find: /^expo-pnpm-catalog$/,
        replacement: fileURLToPath(new URL("src/index.ts", import.meta.url)),
      },
    ],
  },
  test: {
    environment: "node",
    watch: false,
    setupFiles: ["../../vitest.sandbox.mjs"],
  },
});
