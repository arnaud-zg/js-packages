import { defineLibraryConfig } from "../../tsdown.library.mjs";

// package.json keeps its exports by hand: one entry per public path.
export default defineLibraryConfig({
  entry: {
    index: "src/index.ts",
    decide: "src/decide.ts",
    plugin: "src/plugin.ts",
    save: "src/save.ts",
    testing: "src/testing/public.ts",
    cli: "src/cli.ts",
  },
  // The testing kit runs inside its importer's vitest.
  deps: { neverBundle: ["vitest"] },
  exports: false,
});
