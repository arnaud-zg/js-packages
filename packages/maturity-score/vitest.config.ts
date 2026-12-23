import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The examples import the package and its plugins by name: point them at their source, so they run
// without a build.
const src = (file: string) => fileURLToPath(new URL(`src/${file}`, import.meta.url));
const packages = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^maturity-score\/plugin$/, replacement: src("plugin.ts") },
      { find: /^maturity-score\/testing$/, replacement: src("testing/public.ts") },
      { find: /^maturity-score$/, replacement: src("index.ts") },
      {
        find: /^@maturity-score\/(changesets|github|npm)$/,
        replacement: `${packages}/maturity-score-$1/src/index.ts`,
      },
    ],
  },
  test: {
    globals: true,
    environment: "node",
    watch: false,
    setupFiles: ["../../vitest.sandbox.mjs"],
  },
});
