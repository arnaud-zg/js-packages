import path from "node:path";

import type { ReleaseUnit } from "../domain/unit";
import type { ReleaseContext } from "./context";
import { satisfies } from "../domain/nodeEngines";
import { readManifest } from "./manifest";
import { fail } from "./say";

/** What asks for a Node version: the repository, a unit, or a package a unit builds with. */
interface Engine {
  who: string;
  range: string;
}

const nodeRange = (manifest: Record<string, unknown> | null): string | undefined => {
  const engines = manifest?.engines;
  if (typeof engines !== "object" || engines === null) return undefined;
  const { node } = engines as Record<string, unknown>;
  return typeof node === "string" && node.trim() !== "" ? node : undefined;
};

/** A dependency's package.json, where pnpm links it beside the unit, else hoisted to the root. */
const dependencyManifest = (context: ReleaseContext, dir: string, name: string) =>
  readManifest({ files: context.files, dir: path.posix.join(dir, "node_modules", name) }) ??
  readManifest({ files: context.files, dir: path.posix.join("node_modules", name) });

/** Every Node range the repository, the units and the packages they build with ask for. */
const enginesOf = (context: ReleaseContext, units: readonly ReleaseUnit[]): Engine[] => {
  const engines: Engine[] = [];
  const seen = new Set<string>();
  const add = (who: string, manifest: Record<string, unknown> | null) => {
    const range = nodeRange(manifest);
    if (range === undefined || seen.has(who)) return;
    seen.add(who);
    engines.push({ who, range });
  };
  add("package.json", readManifest({ files: context.files, dir: "." }));
  for (const { dir } of units) {
    const manifest = readManifest({ files: context.files, dir });
    add(path.posix.join(dir, "package.json"), manifest);
    const names = Object.keys({ ...manifest?.dependencies, ...manifest?.devDependencies });
    for (const name of names) add(name, dependencyManifest(context, dir, name));
  }
  return engines;
};

/**
 * Before a release builds: the Node on PATH meets every `engines.node` the root, the picked units
 * and their direct dependencies ask for. False, with what asks for more, when it does not; true
 * when Node or a range cannot be read, so a guess never stops a release.
 */
export const nodeMeetsEngines = async (
  context: ReleaseContext,
  units: readonly ReleaseUnit[],
): Promise<boolean> => {
  const engines = enginesOf(context, units);
  if (engines.length === 0) return true;
  const { status, stdout } = await context.shell.capture("node", ["--version"], {
    cwd: context.release.root,
  });
  const version = stdout.trim();
  if (status !== 0 || version === "") return true;
  const unmet = engines.filter(({ range }) => satisfies(version, range) === false);
  if (unmet.length === 0) return true;
  fail(
    context,
    `Node.js ${version} is not one this release builds with`,
    [
      `nothing was written. ${unmet.map(({ who, range }) => `${who} needs node ${range}`).join("; ")}.`,
      "Switch Node (nvm, fnm, volta, mise), then run:",
    ].join(" "),
    ["shiplane"],
  );
  return false;
};
