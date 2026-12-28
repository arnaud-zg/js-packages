import fs from "node:fs";
import path from "node:path";

import type { DeployPath } from "../../domain/deploys";
import type { DisplayChoice } from "../../domain/display";
import type { DeployFlow, Environment } from "../../domain/environment";
import type { TryName } from "../../domain/tries";
import type { ReleaseUnit } from "../../domain/unit";
import type { Feature, ReleaseFlow, ReleaseModule } from "../../modules/module";
import type { ServiceAdapter } from "../../ports/adapter.port";
import type { ConfigReader } from "../../ports/config.port";
import type { ManifestReader } from "../../ports/manifest.port";
import type { Runtime } from "../../ports/runtime.port";
import type { PathOf } from "./optionsFor";
import type { ConfigProblem } from "./problem";
import type { UnitFile } from "./readUnitFile";
import { PrepareSchema } from "../../domain/prepare";
import { flowOfPath, ownPathProblem, stepNames, STRAIGHT_TO_USERS } from "../../domain/releasePath";
import { DEFAULT_TAG_FORMAT, TAG_FORMATS, tagFormatNamed } from "../../domain/tags";
import { isTryNamePreset, TRY_NAMES } from "../../domain/tries";
import { ConfigError } from "../../ports/config.port";
import { deploysApps } from "../chooseEnvironments";
import { releaseFlow } from "../releaseFlow";
import { reasonOf } from "../say";
import { sortProblems } from "./problem";
import { readUnitFile, UNIT_FILE, UNIT_FILES } from "./readUnitFile";
import { replacedKey } from "./replacedKeys";
import { isPerEnvValue, isRecord, referencesIn, valueAt } from "./values";
import { expandPatterns, workspacePatterns } from "./workspaceFolders";

/** A file still under its name from before shiplane, and the name it takes. */
export interface Rename {
  from: string;
  to: string;
}

const renameOf = (file: string): Rename | null =>
  /(^|\/)release\.(config|unit)\./.test(file)
    ? { from: file, to: file.replace(/(^|\/)release\./, "$1shiplane.") }
    : null;

/** The release as composed: the flow, the modules in release order, the features, then the apps. */
export interface Release {
  root: string;
  flow: ReleaseFlow;
  /** What gets released, in release order. */
  modules: ReleaseModule[];
  /** What happens around a release, in the order they run. */
  features: Feature[];
  /** In release order: by module, then by name inside a module. The first is the Latest release. */
  units: ReleaseUnit[];
  problems: ConfigProblem[];
  /** How a tag names a version, such as `{name}@{version}`. */
  tagFormat: string;
  /** The way a release goes to its users (`releasePath`); straight there when nothing names it. */
  appFlow: DeployFlow;
  /** Whether the config names that path: packages alone may leave it out. */
  pathNamed?: boolean;
  /** Set while one step of `releasePath` ships, and `appFlow` holds that step alone. */
  step?: {
    name: Environment;
    /** Its units ship at test versions: an optional step, or a try. */
    test: boolean;
    /** Where users are: anywhere else, nothing says it is out. */
    users: boolean;
    /** The tag users had before what ships, by unit: what is new for them starts there. */
    since?: ReadonlyMap<string, string>;
    /** The steps each unit's values are keyed by. */
    paths: PathOf;
    /** Set when a branch is tried instead of a step: the name it goes under. */
    trying?: string;
  };
  /** How a unit ships when both ways can, as the config asks; unset, each ship asks. */
  via?: DeployPath;
  /** Whether a ship follows the CI runs it starts: true always, false never; unset, in a terminal. */
  watch?: boolean;
  /** The one runtime the builds run on (`runtime`); `nodeRuntime()` when unset. */
  runtime?: Runtime;
  /** How much the release says while it runs, as the config asks. */
  display?: DisplayChoice;
  /** Files still under their name from before shiplane. */
  renames?: Rename[];
  /** The config file it was read from, from the root: `shiplane.config.ts` or `shiplane.yml`. */
  configFile?: string;
  /** Run from the root before each unit ships from this machine, its placeholders filled. */
  prepare?: string;
  /** The labels a release PR carries (`prLabels`); none when unset. */
  prLabels?: readonly string[];
  /** The part of a branch its try is named after (`tryName`); what follows its last `/` when unset. */
  tryName?: TryName;
  /** Whether a release takes down the finished tries of its apps (`cleanTries`); true when unset. */
  cleanTries?: boolean;
}

type Composed = Pick<
  Release,
  | "flow"
  | "modules"
  | "features"
  | "display"
  | "tagFormat"
  | "via"
  | "watch"
  | "runtime"
  | "prepare"
  | "prLabels"
  | "cleanTries"
  | "tryName"
> & {
  units?: string[];
  /** Unset while the config names no path. */
  appFlow?: DeployFlow;
};

export interface LoadOptions {
  /** Where `shiplane` resolves from inside the config; by default, this very package. */
  aliases?: Record<string, string>;
  /** Where each unit's name and version come from: its package.json, as `cli/compose` wires it. */
  manifests: ManifestReader;
}

/** What `loadRelease` reads through: the config's readers and each unit's manifest reader. */
export interface LoadPorts {
  /** One reader per kind of config file, as `cli/compose` wires them; a repository holds one. */
  configs: readonly ConfigReader[];
  manifests: ManifestReader;
}

/** A port no flow fills yet: a release that never loaded has nothing to run on. */
const unset = <Port>(port: string): ServiceAdapter<Port> => ({
  name: "unset",
  create: () => {
    throw new Error(`no ${port} adapter: shiplane.config.ts sets none`);
  },
});

/** The flow of a release that did not load: every port unset. */
const unsetFlow = () =>
  releaseFlow({
    sourceControl: unset("sourceControl"),
    codeHost: unset("codeHost"),
    ciPipeline: unset("ciPipeline"),
    versioning: unset("versioning"),
  });

const FLOW_MISSING = [
  "flow is missing: give it one, such as",
  "flow: releaseFlow({ sourceControl: gitSourceControl(), codeHost: gitHubCodeHost(),",
  "ciPipeline: gitHubActionsCiPipeline(), versioning: changesetsVersioning() }),",
  "from the shiplane-git, shiplane-github and shiplane-changesets plugins",
].join(" ");

const typed = (value: unknown, type: string) =>
  isRecord(value) && value.type === type && typeof value.name === "string";

const isFlow = (value: unknown): value is ReleaseFlow => isRecord(value) && value.type === "flow";
const isModule = (value: unknown): value is ReleaseModule => typed(value, "module");
const isFeature = (value: unknown): value is Feature => typed(value, "feature");

const listOf = <Item>(
  value: unknown,
  key: string,
  is: (candidate: unknown) => candidate is Item,
  example: string,
): Item[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${key} is not a list, such as ${key}: [${example}]`);
  return value.map((item: unknown, index) => {
    if (!is(item)) throw new Error(`${key}[${index}] is not one of its ${key}, such as ${example}`);
    return item;
  });
};

const LEFTOVERS: Record<string, string> = {
  plugins:
    "plugins is gone: defineRelease takes flow, modules and features, such as modules: [backendService({ serverHosting: flyServerHosting() })]",
  latest: "latest is gone: the first app of the first module is the Latest release",
};

/** The modules, their names unique and their adapters' settings free of `module`. */
const checkModules = (modules: readonly ReleaseModule[], features: readonly Feature[]) => {
  const names = [...modules, ...features].map(({ name }) => name);
  names.forEach((name, index) => {
    if (names.indexOf(name) !== index) {
      throw new Error(
        `two modules are named "${name}": give one its own, such as { name: "${name}-2", ... }`,
      );
    }
  });
  const clash = modules.find(({ settings }) => "module" in settings.shape);
  if (clash) {
    throw new Error(
      `"module" is reserved for the unit file's module, yet ${clash.name}'s adapter takes it`,
    );
  }
};

/** Each feature's options, read against the steps the release ships to. */
const checkFeatures = (features: readonly Feature[], environments: readonly Environment[]) => {
  for (const feature of features) {
    const problem = feature.check?.({ environments });
    if (problem) throw new Error(problem);
  }
};

const tagFormatOf = (tag: unknown) => {
  if (tag === undefined) return DEFAULT_TAG_FORMAT;
  const format = typeof tag === "string" ? tagFormatNamed(tag) : undefined;
  if (!format?.includes("{version}")) {
    const names = Object.keys(TAG_FORMATS)
      .map((name) => `"${name}"`)
      .join(", ");
    throw new Error(`tag is one of ${names}, or a format naming the version, such as "v{version}"`);
  }
  return format;
};

/** What the config file declared, checked: the first problem is thrown. */
const checkConfig = (loaded: unknown): Composed => {
  if (!isRecord(loaded)) throw new Error("its default export is not defineRelease({ modules })");
  for (const [key, message] of Object.entries(LEFTOVERS)) {
    if (key in loaded) throw new Error(message);
  }
  const replaced = replacedKey(loaded);
  if (replaced) throw new Error(replaced);
  if (loaded.flow === undefined) throw new Error(FLOW_MISSING);
  if (!isFlow(loaded.flow)) {
    throw new Error("flow is not a release flow, such as flow: releaseFlow({ ... })");
  }
  checkAutoMerge(loaded.flow);
  const modules = listOf(loaded.modules, "modules", isModule, "webApp({ ... })");
  const features = listOf(loaded.features, "features", isFeature, "releaseComments({ ... })");
  checkModules(modules, features);
  const units = Array.isArray(loaded.units)
    ? loaded.units.filter((unit): unit is string => typeof unit === "string")
    : undefined;
  const display = isRecord(loaded.display) ? loaded.display : {};
  const releasePath = releasePathOf(loaded);
  checkOwnPaths(modules, releasePath);
  checkFeatures(features, (releasePath ?? STRAIGHT_TO_USERS).path);
  const flag = (value: unknown) => (typeof value === "boolean" ? value : undefined);
  return {
    flow: loaded.flow,
    modules,
    features,
    units,
    display: { verbose: flag(display.verbose), mascot: mascotOf(display.mascot) },
    tagFormat: tagFormatOf(loaded.tag),
    via: viaOf(loaded.via),
    watch: watchOf(loaded.watch),
    ...runtimeOf(loaded.runtime),
    ...(releasePath ? { appFlow: releasePath } : {}),
    ...prepareOf(loaded.prepare),
    ...prLabelsOf(loaded.prLabels),
    ...cleanTriesOf(loaded.cleanTries),
    ...tryNameOf(loaded.tryName),
  };
};

/** `releasePath`: the steps every release goes through, or undefined while the config names none. */
const releasePathOf = (loaded: Record<string, unknown>): DeployFlow | undefined => {
  if (loaded.releasePath === undefined) return undefined;
  const flow = flowOfPath(loaded.releasePath);
  if (typeof flow === "string") throw new Error(`releasePath: ${flow}`);
  return flow;
};

/** Each module's own path fits the release's: the same steps, in the same order, fewer of them. */
const checkOwnPaths = (modules: readonly ReleaseModule[], release: DeployFlow | undefined) => {
  for (const { name, releasePath } of modules) {
    if (releasePath === undefined) continue;
    const own = flowOfPath(releasePath);
    const problem =
      typeof own === "string"
        ? own
        : release
          ? ownPathProblem(own, release)
          : "give the release a releasePath first, with every step";
    if (problem) throw new Error(`the releasePath of ${name}: ${problem}`);
  }
};

/** Whether a unit deploys: an app, neither a package nor something only released. */
const deploys = (modules: readonly ReleaseModule[], unit: ReleaseUnit) => {
  const module = modules.find(({ name }) => name === unit.module);
  return module !== undefined && deploysApps(module);
};

/** `autoMerge` is a choice, and never one that skips the approval the same config requires. */
const checkAutoMerge = ({ approval, autoMerge }: ReleaseFlow) => {
  if (typeof autoMerge !== "boolean") {
    throw new Error("autoMerge is true (merge without a review) or false (a person merges)");
  }
  if (autoMerge && approval === "required") {
    throw new Error(
      'autoMerge merges without a review, and approval: "required" asks for one: keep one',
    );
  }
};

/** The config's `prLabels`: label names, kept in order. */
const prLabelsOf = (value: unknown) => {
  if (value === undefined) return {};
  if (
    !Array.isArray(value) ||
    !value.every((label): label is string => typeof label === "string" && label !== "")
  ) {
    throw new Error('prLabels is a list of label names, such as ["type: chore"]');
  }
  return { prLabels: value };
};

/** The config's `tryName`: a preset by its name, or a function of the config's own. */
const tryNameOf = (value: unknown): { tryName?: TryName } => {
  if (value === undefined) return {};
  if (isTryNamePreset(value)) return { tryName: value };
  if (typeof value === "function") return { tryName: value as Exclude<TryName, string> };
  const presets = Object.keys(TRY_NAMES).map((name) => `"${name}"`);
  throw new Error(
    `tryName is ${presets.join(", ")}, or a function giving the part of the branch to keep, such as (branch) => branch.replace("team/", "")`,
  );
};

/** The config's `cleanTries`: on unless it says false. */
const cleanTriesOf = (value: unknown) => {
  if (value === undefined) return {};
  if (typeof value !== "boolean") {
    throw new Error(
      "cleanTries is true (a release removes finished tries) or false (it never does)",
    );
  }
  return { cleanTries: value };
};

/** The config's `prepare`, its placeholders known; the first problem is thrown. */
const prepareOf = (value: unknown) => {
  if (value === undefined) return {};
  const parsed = PrepareSchema.safeParse(value);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message);
  return { prepare: parsed.data };
};

/** The config names a way by its port, never its provider: "ci" is whatever CI the flow uses. */
const viaOf = (via: unknown): DeployPath | undefined => {
  if (via === undefined) return undefined;
  if (via === "ci" || via === "local") return via;
  throw new Error('via is "ci" (the CI pipeline) or "local" (this machine)');
};

/** Whether to follow the CI runs a ship starts: said once in the config, or asked each ship. */
const watchOf = (watch: unknown): boolean | undefined => {
  if (watch === undefined || typeof watch === "boolean") return watch;
  throw new Error("watch is true (follow the runs a ship starts) or false (never follow them)");
};

const isRuntime = (value: unknown): value is Runtime =>
  isRecord(value) &&
  typeof value.name === "string" &&
  isRecord(value.version) &&
  typeof value.rangeOf === "function" &&
  Array.isArray(value.installs);

/** The one runtime the builds run on: a runtime adapter such as `nodeRuntime()`. */
const runtimeOf = (value: unknown) => {
  if (value === undefined) return {};
  if (!isRuntime(value)) throw new Error("runtime is one runtime adapter, such as nodeRuntime()");
  return { runtime: value };
};

/** A config's mascot: true, false, frames per mood, or a function; anything else is ignored. */
const mascotOf = (value: unknown): DisplayChoice["mascot"] => {
  if (typeof value === "boolean" || typeof value === "function")
    return value as DisplayChoice["mascot"];
  if (!isRecord(value)) return undefined;
  const frames = Object.entries(value).filter(
    ([, list]) => Array.isArray(list) && list.every((frame) => typeof frame === "string"),
  );
  return frames.length > 0 ? Object.fromEntries(frames) : undefined;
};

interface Read {
  unit: ReleaseUnit;
  file: UnitFile;
}

/** Apps in release order: by module as the config lists them, then by name. */
const inReleaseOrder = (read: readonly Read[], modules: readonly ReleaseModule[]) => {
  const rank = (unit: ReleaseUnit) => modules.findIndex(({ name }) => name === unit.module);
  return [...read].sort(
    (left, right) =>
      rank(left.unit) - rank(right.unit) || left.unit.name.localeCompare(right.unit.name),
  );
};

const referenceProblems = (
  { unit, file }: Read,
  ordered: readonly Read[],
  stepsOf: (unit: ReleaseUnit) => readonly Environment[],
): ConfigProblem[] =>
  referencesIn(unit.options).flatMap(({ unit: name, key, at }) => {
    const other = ordered.find((candidate) => candidate.unit.name === name)?.unit;
    const line = file.lineOf(at);
    if (!other) {
      return [{ file: unit.file, line, message: `"${name}" has no ${UNIT_FILE} to read from` }];
    }
    const value = valueAt(other.options, key.split("."));
    if (value === undefined) {
      return [{ file: unit.file, line, message: `"${name}" has no "${key}" in ${other.file}` }];
    }
    const missing = isPerEnvValue(value, stepsOf(other))
      ? stepsOf(unit).filter((step) => !(step in value))
      : [];
    if (missing.length > 0) {
      return [
        {
          file: unit.file,
          line,
          message: `"${unit.name}" reads ${name}.${key} on ${missing.join(", ")}, where ${name} never goes`,
          hint: `write the value for ${missing.join(", ")} in ${unit.file}`,
        },
      ];
    }
    const position = (target: ReleaseUnit) =>
      ordered.findIndex((candidate) => candidate.unit === target);
    if (other !== unit && position(other) > position(unit)) {
      return [
        {
          file: unit.file,
          line,
          message: `"${unit.name}" reads ${name}.${key}, which is released after it`,
          hint:
            other.module === unit.module
              ? `${unit.name} and ${name} share ${unit.module}: give ${name} a module of its own, listed first`
              : `move ${other.module} before ${unit.module} in the modules of shiplane.config.ts`,
        },
      ];
    }
    return [];
  });

/**
 * The release as written: what `shiplane.config.ts` composes, and one app per folder that holds a
 * `shiplane.unit.yml`, in release order. Every problem is collected, never thrown.
 */
export const loadRelease = async (root: string, ports: LoadPorts): Promise<Release> => {
  const empty = (problems: ConfigProblem[]): Release => ({
    root,
    flow: unsetFlow(),
    tagFormat: DEFAULT_TAG_FORMAT,
    appFlow: STRAIGHT_TO_USERS,
    modules: [],
    features: [],
    units: [],
    problems,
  });
  const found = ports.configs.flatMap((reader) => {
    const file = reader.find(root);
    return file ? [{ reader, file }] : [];
  });
  if (found.length > 1) {
    const names = found.map(({ file }) => path.basename(file));
    return empty([
      {
        file: names[1] ?? "",
        message: `${names.join(" and ")} both hold the config: shiplane reads one`,
        hint: "keep one; shiplane migrate writes shiplane.yml from shiplane.config.ts",
      },
    ]);
  }
  const [chosen] = found;
  if (!chosen) {
    return empty([
      {
        file: "shiplane.config.ts",
        message: "No shiplane.config.ts in this repository",
        hint: "shiplane setup writes it, with a shiplane.unit.yml next to each app",
      },
    ]);
  }
  const configFile = chosen.file;
  let config: Composed;
  try {
    config = checkConfig(await chosen.reader.read(configFile));
  } catch (error) {
    const file = path.basename(configFile);
    if (error instanceof ConfigError) {
      return empty([
        {
          file,
          ...(error.line === undefined ? {} : { line: error.line }),
          message: error.message,
          ...(error.hint === undefined ? {} : { hint: error.hint }),
        },
      ]);
    }
    const reason = reasonOf(error);
    return empty([{ file, message: `it did not load: ${reason.split("\n")[0]}` }]);
  }
  const { manifests } = ports;
  const problems: ConfigProblem[] = [];
  const features = config.features.map(({ name }) => name);
  const readUnits = (environments: readonly Environment[] | undefined) => {
    const found: ConfigProblem[] = [];
    const read: Read[] = expandPatterns(root, config.units ?? workspacePatterns(root)).flatMap(
      (dir) => {
        const relative = UNIT_FILES.map((name) => path.posix.join(dir, name)).find((file) =>
          fs.existsSync(path.join(root, file)),
        );
        if (!relative) return [];
        const result = readUnitFile(
          relative,
          fs.readFileSync(path.join(root, relative), "utf8"),
          config.modules,
          features,
          environments,
        );
        found.push(...result.problems);
        const manifest = manifests.read(root, dir);
        if (!manifest) {
          found.push({
            file: relative,
            message: fs.existsSync(path.join(root, dir, "package.json"))
              ? "the package.json next to it needs a name and a version"
              : "no package.json next to it to read its name and version",
          });
        }
        if (!result.unit || !manifest) return [];
        const unit: ReleaseUnit = {
          name: dir === "." ? manifest.name.replace(/^@[^/]+\//, "") : path.posix.basename(dir),
          dir,
          file: relative,
          packageName: manifest.name,
          version: manifest.version,
          module: result.unit.module,
          ...(result.unit.buildCommand ? { buildCommand: result.unit.buildCommand } : {}),
          ...(result.unit.checkEnvBeforeDeploy
            ? { checkEnvBeforeDeploy: result.unit.checkEnvBeforeDeploy }
            : {}),
          ...(result.unit.secrets ? { secrets: result.unit.secrets } : {}),
          options: result.unit.options,
          after: [],
        };
        return [{ unit, file: result.unit }];
      },
    );
    return { read, found };
  };
  // With no environment named, whether one is needed is the units' to say: read them first.
  const named = config.appFlow?.path;
  const first = readUnits(named);
  const apps = first.read.filter(({ unit }) => deploys(config.modules, unit));
  const { read, found: unitProblems } =
    named || apps.length > 0 ? first : readUnits(STRAIGHT_TO_USERS.path);
  problems.push(...unitProblems);
  if (!named && apps.length > 0) {
    problems.push({
      file: path.basename(configFile),
      message: `${apps.map(({ unit }) => unit.name).join(", ")} deploy${apps.length === 1 ? "s" : ""}, and nothing says where`,
      hint: 'add releasePath: ["<first>", "<where users are>"], with the names your unit files use',
    });
  }

  const ordered = inReleaseOrder(read, config.modules);
  const stepsOfUnit = (unit: ReleaseUnit) => {
    const own = config.modules.find(({ name }) => name === unit.module)?.releasePath;
    return own ? stepNames(own) : (config.appFlow ?? STRAIGHT_TO_USERS).path;
  };
  ordered.forEach((entry, index) => {
    const twin = ordered.findIndex(({ unit }) => unit.name === entry.unit.name);
    if (twin !== index) {
      problems.push({
        file: entry.unit.file,
        message: `two folders are both named "${entry.unit.name}"`,
        hint: `rename one of ${ordered[twin]?.unit.dir} and ${entry.unit.dir}`,
      });
    }
    problems.push(...referenceProblems(entry, ordered, stepsOfUnit));
    entry.unit.after = [
      ...new Set(referencesIn(entry.unit.options).map(({ unit }) => unit)),
    ].filter((name) => name !== entry.unit.name && ordered.some(({ unit }) => unit.name === name));
  });

  // Such a platform builds what users get from what runs before it: one of each, or no users yet.
  if (config.appFlow) {
    for (const { unit } of apps) {
      const module = config.modules.find(({ name }) => name === unit.module);
      if (!module?.decidedBy) continue;
      const names = module.releasePath ? stepNames(module.releasePath) : config.appFlow.path;
      if (names.length === 2) continue;
      problems.push({
        file: path.basename(configFile),
        message: `${unit.name} needs two environments, one before users and theirs: not ${names.join(", ")}`,
        hint: `give ${module.name} its own two steps, such as releasePath: ["<before users>", "${names.at(-1)}"]`,
      });
    }
  }

  if (ordered.length > 1 && !config.tagFormat.includes("{name}")) {
    problems.push({
      file: path.basename(configFile),
      message: `tag "${config.tagFormat}" names no unit, so ${ordered.length} units would share each tag`,
      hint: 'add {name} to the format, such as "{name}--v{version}", or release one unit',
    });
  }

  return {
    root,
    flow: config.flow,
    modules: config.modules,
    features: config.features,
    ...(config.via ? { via: config.via } : {}),
    ...(config.watch === undefined ? {} : { watch: config.watch }),
    ...(config.runtime === undefined ? {} : { runtime: config.runtime }),
    appFlow: config.appFlow ?? STRAIGHT_TO_USERS,
    ...(config.appFlow ? { pathNamed: true } : {}),
    units: ordered.map(({ unit }) => unit),
    problems: sortProblems(problems),
    display: config.display,
    configFile: path.basename(configFile),
    renames: [path.basename(configFile), ...ordered.map(({ unit }) => unit.file)].flatMap(
      (file) => renameOf(file) ?? [],
    ),
    tagFormat: config.tagFormat,
    ...(config.prepare === undefined ? {} : { prepare: config.prepare }),
    ...(config.prLabels === undefined ? {} : { prLabels: config.prLabels }),
    ...(config.cleanTries === undefined ? {} : { cleanTries: config.cleanTries }),
    ...(config.tryName === undefined ? {} : { tryName: config.tryName }),
  };
};
