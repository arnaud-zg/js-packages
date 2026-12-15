// Runs one of this repository's own commands from its TypeScript source, so it needs no build and
// is never out of date: `node scripts/from-source.mjs shiplane promote`.
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(import.meta.dirname, "..");
const PACKAGES = path.join(ROOT, "packages");
const NAMES = /^(?:@shiplane\/|@maturity-score\/|shiplane$|maturity-score$)/;

/** What an import names, and the source file its package.json entry is built from. */
const sources = new Map(
  fs.readdirSync(PACKAGES).flatMap((folder) => {
    const manifest = path.join(PACKAGES, folder, "package.json");
    if (!fs.existsSync(manifest)) return [];
    const { name, exports = {} } = JSON.parse(fs.readFileSync(manifest, "utf8"));
    if (!NAMES.test(name)) return [];
    return Object.keys(exports).flatMap((entry) => {
      const base = path.join(PACKAGES, folder, "src", entry === "." ? "index" : entry);
      const file = [`${base}.ts`, path.join(base, "public.ts")].find((at) => fs.existsSync(at));
      return file ? [[path.posix.join(name, entry), pathToFileURL(file).href]] : [];
    });
  }),
);

// shiplane reads its config with jiti, which would load a second copy of each package: errors are
// told apart by their class, so one copy is a must. The config loads as any other file here.
const JITI = `import { pathToFileURL } from "node:url";
let reads = 0;
export const createJiti = () => ({
  import: async (file, options) => {
    const loaded = await import(pathToFileURL(file).href + "?read=" + (reads += 1));
    return options?.default ? loaded.default : loaded;
  },
});`;
sources.set("jiti", `data:text/javascript,${encodeURIComponent(JITI)}`);

const isSource = (url = "") =>
  url.startsWith(`${pathToFileURL(ROOT).href}/`) && !url.includes("/node_modules/");

registerHooks({
  resolve: (specifier, context, next) => {
    const url = sources.get(specifier);
    if (url) return { url, shortCircuit: true };
    if (specifier.startsWith(".") && isSource(context.parentURL)) {
      const base = fileURLToPath(new URL(specifier, context.parentURL));
      const file = [`${base}.ts`, path.join(base, "index.ts")].find((at) => fs.existsSync(at));
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load: (url, context, next) => {
    const [plain = url] = url.split("?");
    if (!isSource(plain) || !plain.endsWith(".ts")) return next(url, context);
    const file = fileURLToPath(plain);
    const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      fileName: file,
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2023,
        inlineSourceMap: true,
      },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});

const [command = ""] = process.argv.splice(2, 1);
await import(pathToFileURL(path.join(PACKAGES, command, "src/cli.ts")).href);
