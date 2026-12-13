import { defineLibraryConfig } from "../../tsdown.library.mjs";

// The command is its own entry, so importing the library never runs it. package.json keeps its
// exports and bin.
export default defineLibraryConfig({
  entry: { index: "src/index.ts", cli: "src/cli.ts" },
  format: ["esm"],
  exports: false,
});
