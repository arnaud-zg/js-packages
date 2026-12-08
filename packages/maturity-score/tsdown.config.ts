import { defineLibraryConfig } from "../../tsdown.library.mjs";

// package.json keeps its exports by hand: the config API, the plugin API, the testing kit, the CLI.
export default defineLibraryConfig({
  entry: {
    index: "src/index.ts",
    plugin: "src/plugin.ts",
    testing: "src/testing/public.ts",
    cli: "src/cli.ts",
  },
  // The testing kit runs inside its importer's vitest.
  deps: { neverBundle: ["vitest"] },
  exports: false,
});
