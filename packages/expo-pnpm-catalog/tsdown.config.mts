import { defineLibraryConfig } from "../../tsdown.library.mjs";

// ES modules only: Node >=22.12 loads them with require() too. package.json keeps its exports and bin.
export default defineLibraryConfig({
  entry: { index: "src/index.ts", cli: "src/cli.ts" },
  format: ["esm"],
  exports: false,
});
