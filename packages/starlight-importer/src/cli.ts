#!/usr/bin/env node
// starlight-importer --source github --out <content folder> --sidebar <file> [--root .]
//   [--base /docs] [--only a,b] [--ref <commit>]
// Imports the docs into Starlight. Exits 1, writing nothing, when any page has something to fix.
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import type { SourceFactory } from "./source.port";
import { importDocs } from "./importer";
import { report, writeImport } from "./write";

const USAGE =
  "usage: starlight-importer --source <name> --out <content folder> --sidebar <file> " +
  "[--root <checkout>] [--base <path>] [--only <a,b>] [--ref <commit>]";

const fail = (message: string): never => {
  console.error(`starlight-importer: ${message}`);
  process.exit(2);
};

/** `github` is `@starlight-importer/github`; any other package name is taken as written. */
const sourcePackage = (name: string) =>
  name.startsWith("@") || name.includes("/") ? name : `@starlight-importer/${name}`;

/** The source package as the project in the current folder installed it. */
const loadSource = async (name: string): Promise<SourceFactory> => {
  const wanted = sourcePackage(name);
  const require = createRequire(path.join(process.cwd(), "package.json"));
  let file: string;
  try {
    file = require.resolve(wanted);
  } catch {
    return fail(`${wanted} is not installed here: add it to your devDependencies`);
  }
  const loaded = (await import(pathToFileURL(file).href)) as { source?: unknown };
  if (typeof loaded.source !== "function") return fail(`${wanted} exports no source`);
  return loaded.source as SourceFactory;
};

const { values } = parseArgs({
  options: {
    source: { type: "string" },
    root: { type: "string", default: "." },
    out: { type: "string" },
    sidebar: { type: "string" },
    base: { type: "string", default: "" },
    only: { type: "string" },
    ref: { type: "string" },
  },
});

if (!values.source || !values.out || !values.sidebar) fail(USAGE);

const root = path.resolve(values.root);
const source = (await loadSource(values.source ?? ""))({
  root,
  ...(values.ref ? { ref: values.ref } : {}),
});
const imported = importDocs({
  source,
  base: values.base,
  ...(values.only ? { only: values.only.split(",").map((name) => name.trim()) } : {}),
});
report(imported, `${root}${values.ref ? ` (${values.ref})` : ""}`);
if (imported.problems.length > 0) process.exit(1);
writeImport(imported, path.resolve(values.out ?? ""), path.resolve(values.sidebar ?? ""));
