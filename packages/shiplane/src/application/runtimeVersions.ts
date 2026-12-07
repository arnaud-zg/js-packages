import path from "node:path";

import type { ReleaseUnit } from "../domain/unit";
import type { Runtime } from "../ports/runtime.port";
import type { ReleaseContext } from "./context";
import { newest, parseVersion, satisfies } from "../domain/versionRange";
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

/**
 * What one runtime's installed version misses: null when it fits or nothing asks; `version` null
 * when it cannot be read. A range that cannot be read fits.
 */
const switchNeeded = async (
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
  const read = stdout.trim();
  const version = status === 0 && parseVersion(read) !== null ? read : null;
  if (version === null) return { version, asked, unmet: [] };
  const unmet = asked.filter(({ range }) => satisfies(version, range) === false);
  return unmet.length === 0 ? null : { version, asked, unmet };
};

/** `$NAME`, or `${NAME:-default}` that takes the default when NAME is unset, as a shell reads it. */
const VARIABLE = /\$\{([A-Za-z_]\w*):-([^}]*)\}|\$([A-Za-z_]\w*)/g;

/**
 * A line of `installs` with each variable filled in, then a leading `~` as the home folder: null
 * when a variable without a default is unset, or no `*` marks the version.
 */
const expand = ({ shell }: ReleaseContext, line: string) => {
  let unset = 0;
  const filled = line
    .replace(VARIABLE, (_, name?: string, fallback?: string, bare?: string) => {
      const value = shell.env(name ?? bare ?? "") || fallback;
      if (value === undefined) unset += 1;
      return value ?? "";
    })
    .replace(/^~(?=\/|$)/, () => {
      const home = shell.env("HOME");
      if (!home) unset += 1;
      return home ?? "";
    });
  const star = filled.indexOf("*");
  if (unset > 0 || star === -1) return null;
  const below = filled.slice(star + 1).replace(/^\//, "");
  return { parent: filled.slice(0, star).replace(/\/$/, ""), below: below === "" ? "bin" : below };
};

/** The newest installed version that meets every range, with the folder its command is in. */
const installedFit = (context: ReleaseContext, runtime: Runtime, asked: readonly Asked[]) => {
  const found = new Map<string, string>();
  for (const line of runtime.installs) {
    const at = expand(context, line);
    if (!at) continue;
    for (const version of context.files.folders(at.parent)) {
      const bin = path.join(at.parent, version, at.below);
      const fits = asked.every(({ range }) => satisfies(version, range) !== false);
      if (fits && !found.has(version) && context.files.exists(bin)) found.set(version, bin);
    }
  }
  const version = newest([...found.keys()]);
  return version === undefined ? null : { version, bin: found.get(version) ?? "" };
};

/**
 * Before a release asks anything: the runtime on PATH meets every range the root, the units that
 * build and their direct dependencies ask of it. When it does not, or its version cannot be read,
 * the newest installed version that fits goes first on PATH, without a word. False, with what asks
 * for which version, only when a version that misses is read and none installed fits.
 */
export const runtimeMeetsRanges = async (
  context: ReleaseContext,
  units: readonly ReleaseUnit[],
): Promise<boolean> => {
  const { runtime, shell } = context;
  const needed = await switchNeeded(context, runtime, manifestsOf(context, units));
  if (!needed) return true;
  const fit = shell.prependPath ? installedFit(context, runtime, needed.asked) : null;
  if (fit) shell.prependPath?.(fit.bin);
  if (fit || needed.version === null) return true;
  const needs = needed.unmet.map(({ who, range }) => `${who} needs ${range}`).join("; ");
  fail(
    context,
    `${runtime.name} ${needed.version} is not one this release builds with`,
    `nothing was written. ${needs}. Switch ${runtime.name}, then run:`,
    ["shiplane"],
  );
  return false;
};
