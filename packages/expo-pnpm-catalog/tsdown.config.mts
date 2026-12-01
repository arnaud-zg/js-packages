import { defineLibraryConfig } from "../../tsdown.library.mjs";

// ES modules first, CommonJS beside them so require() keeps working. package.json keeps its exports and bin.
export default defineLibraryConfig({
  entry: { index: "src/index.ts", cli: "src/cli.ts" },
  format: ["esm", "cjs"],
  exports: false,
});
