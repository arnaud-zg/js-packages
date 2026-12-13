import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The examples import the package by name, as a reader does: point it at its source, so they run
  // without a build.
  resolve: {
    alias: [
      {
        find: /^agent-context-budget$/,
        replacement: fileURLToPath(new URL("src/index.ts", import.meta.url)),
      },
    ],
  },
  test: {
    environment: "node",
    watch: false,
  },
});
