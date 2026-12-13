import { fileURLToPath } from "node:url";
import pluginReact from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [pluginReact()],
  resolve: {
    alias: [
      // react-native's Flow syntax breaks Vite/Rollup — react-native-web is a drop-in for tests.
      { find: /^react-native$/, replacement: "react-native-web" },
      // The examples import the package by name, as an app does: point it at its source.
      {
        find: /^expo-native-guard$/,
        replacement: fileURLToPath(new URL("src/index.ts", import.meta.url)),
      },
    ],
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./vitest.setup.ts",
    // `*.test-d.tsx` files are type-checked on every `vitest run`, never executed.
    typecheck: { enabled: true, tsconfig: "./tsconfig.json" },
    watch: false,
  },
});
