import { defineLibraryConfig } from "../../tsdown.library.mjs";

// package.json keeps its exports by hand: one entry per public path.
export default defineLibraryConfig({
  entry: {
    index: "src/index.ts",
    plugin: "src/plugin.ts",
  },
  exports: false,
});
