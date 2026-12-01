import path from "node:path";

import type { ReleaseUnit } from "../domain/unit";
import type { Runtime } from "../ports/runtime.port";
import type { ReleaseContext } from "./context";
import { satisfies } from "../domain/versionRange";
import { readManifest } from "./manifest";
import { fail } from "./say";

/** What asks a runtime for a version: the repository, a unit, or a package a unit builds with. */
interface Asked {
  who: string;
  range: string;
}

/** Every package.json the build reads a range from: the root, each unit, its direct dependencies. */
const manifestsOf = ({ files }: ReleaseContext, units: readonly ReleaseUnit[]) => {
  const read = (dir: string) => readManifest({ files, dir });
  const found = new Map<string, Record<string, unknown>>();
  const add = (who: string, manifest: Record<string, unknown> | null) => {
    if (manifest && !found.has(who)) found.set(who, manifest);
  };
  add("package.json", read("."));
  for (const { dir } of units) {
    const manifest = read(dir);
    add(path.posix.join(dir, "package.json"), manifest);
    const names = Object.keys({ ...manifest?.dependencies, ...manifest?.devDependencies });
    // Where pnpm links it beside the unit, else hoisted to the root.
    for (const name of names) {
      add(name, read(path.posix.join(dir, "node_modules", name)) ?? read(`node_modules/${name}`));
    }
  }
  return found;
};

/** The ranges one runtime's installed version does not meet; none when it cannot be read. */
const unmetFor = async (
  { shell, release }: ReleaseContext,
  runtime: Runtime,
  manifests: ReadonlyMap<string, Record<string, unknown>>,
) => {
  const asked: Asked[] = [...manifests].flatMap(([who, manifest]) => {
    const range = runtime.rangeOf(manifest);
    return range === undefined ? [] : [{ who, range }];
  });
  if (asked.length === 0) return null;
  const { command, args } = runtime.version;
  const { status, stdout } = await shell.capture(command, args, { cwd: release.root });
  const version = stdout.trim();
  if (status !== 0 || version === "") return null;
  const unmet = asked.filter(({ range }) => satisfies(version, range) === false);
  return unmet.length === 0 ? null : { version, unmet };
};

/**
 * Before a release asks anything: each runtime on PATH meets every range the root, the units that
 * build and their direct dependencies ask of it. False, with what asks for which version, when one does not;
 * a version or range that cannot be read never stops a release.
 */
export const runtimesMeetRanges = async (
  context: ReleaseContext,
  units: readonly ReleaseUnit[],
): Promise<boolean> => {
  if (context.runtimes.length === 0) return true;
  const manifests = manifestsOf(context, units);
  for (const runtime of context.runtimes) {
    const found = await unmetFor(context, runtime, manifests);
    if (!found) continue;
    const needs = found.unmet.map(({ who, range }) => `${who} needs ${range}`).join("; ");
    fail(
      context,
      `${runtime.name} ${found.version} is not one this release builds with`,
      `nothing was written. ${needs}. Switch ${runtime.name}, then run:`,
      ["shiplane"],
    );
    return false;
  }
  return true;
};
