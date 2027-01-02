import type { LoadOptions, Release } from "../application/config/loadRelease";
import type { ReleaseContext, Services } from "../application/context";
import type { SetupContext } from "../application/setupContext";
import type { DisplayChoice } from "../domain/display";
import type { Open } from "../modules/module";
import type { Shell } from "../ports/shell.port";
import type { Output, Progress, Prompter } from "../ports/terminal.port";
import { tsConfig } from "../adapters/config/ts-config.adapter";
import { yamlConfig } from "../adapters/config/yaml-config.adapter";
import { nodeFiles } from "../adapters/files/node-files.adapter";
import { packageJsonManifest } from "../adapters/manifest/package-json-manifest.adapter";
import { nodeRuntime } from "../adapters/runtime/node-runtime.adapter";
import { systemShell } from "../adapters/shell/system-shell.adapter";
import { terminalProgress } from "../adapters/terminal/terminal-progress.adapter";
import {
  onGitHubActions,
  systemClock,
  terminalOutput,
  terminalPrompter,
} from "../adapters/terminal/terminal.adapter";
import { webToolReleases } from "../adapters/tool-releases/tool-releases.adapter";
import { loadRelease } from "../application/config/loadRelease";
import { resolveDisplay } from "../domain/display";
import { installedVersion } from "./installed";
import { installedAdapters, installedCatalog } from "./plugins";

/** The config files a repository may hold, each with its reader: shiplane.config.ts, shiplane.yml. */
export const configReaders = ({ aliases }: { aliases?: Record<string, string> } = {}) => [
  tsConfig({ aliases }),
  yamlConfig({ catalog: installedCatalog, aliases }),
];

/** The release as written on disk, each unit's name and version read from its package.json. */
export const loadReleaseOnDisk = (root: string, options: Partial<LoadOptions> = {}) =>
  loadRelease(root, {
    configs: configReaders({ aliases: options.aliases }),
    manifests: options.manifests ?? packageJsonManifest,
  });

/** The release from one kind of config file only: what `shiplane migrate` compares. */
export const loadReleaseFrom = (
  root: string,
  from: "ts" | "yaml",
  { aliases }: { aliases?: Record<string, string> } = {},
) => {
  const [ts, yaml] = configReaders({ aliases });
  const reader = from === "ts" ? ts : yaml;
  return loadRelease(root, {
    configs: reader ? [reader] : [],
    manifests: packageJsonManifest,
  });
};

/** Creates each port the flow runs on, for this repository. */
export const composeServices = (release: Release, open: Open): Services => ({
  sourceControl: open(release.flow.sourceControl),
  codeHost: open(release.flow.codeHost),
  ciPipeline: open(release.flow.ciPipeline),
  versioning: open(release.flow.versioning),
});

/** Ports created on demand, in this repository, through this shell. */
export const opener =
  (root: string, shell: Shell): Open =>
  (adapter) =>
    adapter.create({ root, shell });

/** What a run may take instead of this machine's: a scripted person, a recorded terminal or shell. */
export interface ContextIo {
  prompter?: Prompter;
  output?: Output;
  progress?: Progress;
  shell?: Shell;
  /** Where `shiplane` resolves from inside the config. */
  aliases?: Record<string, string>;
  /** What setup runs on instead of this machine's: files, adapters, the release loader. */
  setup?: Partial<SetupContext>;
}

/** How this terminal shows a run, and whether its progress animates: in a terminal, off CI. */
const terminalDisplay = (config: DisplayChoice, flags: DisplayChoice) => {
  const ci = onGitHubActions() || systemShell.env("CI") === "true";
  const tty = Boolean(process.stdout.isTTY);
  const display = resolveDisplay(config, flags, {
    tty,
    ci,
    noMotion: Boolean(systemShell.env("NO_MOTION")),
  });
  return { display, animates: tty && !ci };
};

/** A context wired to this machine: its shell, its terminal, its clock, unless `io` says otherwise. */
export const composeContext = (
  release: Release,
  {
    yes,
    only = false,
    watch,
    otp,
    display: flags,
  }: {
    yes: boolean;
    only?: boolean;
    watch?: boolean;
    otp?: string;
    display: DisplayChoice;
  },
  io: ContextIo = {},
): ReleaseContext => {
  const { display, animates } = terminalDisplay(release.display ?? {}, flags);
  const { shell = systemShell } = io;
  const output = io.output ?? terminalOutput;
  const open = opener(release.root, shell);
  return {
    release,
    load: () => loadReleaseOnDisk(release.root, { aliases: io.aliases }),
    services: composeServices(release, open),
    open,
    prompter: io.prompter ?? terminalPrompter(display),
    output,
    progress: io.progress ?? terminalProgress(display, animates),
    clock: systemClock,
    shell,
    files: nodeFiles(release.root),
    filesAt: nodeFiles,
    runtime: release.runtime ?? nodeRuntime(),
    toolReleases: webToolReleases(),
    options: {
      yes,
      ci: onGitHubActions(),
      ...(only ? { only } : {}),
      ...(watch === undefined ? {} : { watch }),
      ...(otp === undefined ? {} : { otp }),
    },
  };
};

/** What setup, doctor and the rest need: the repository on disk and the adapters installed. */
export const composeSetup = async (
  root: string,
  io: Partial<SetupContext> = {},
): Promise<SetupContext> => {
  const { display, animates } = terminalDisplay({}, { mascot: false });
  return {
    root,
    files: nodeFiles(root),
    shell: systemShell,
    prompter: terminalPrompter(),
    output: terminalOutput,
    adapters: io.adapters ?? (await installedAdapters(root)),
    load: () => loadReleaseOnDisk(root),
    progress: terminalProgress(display, animates),
    compose: (release) => composeContext(release, { yes: true, display: { mascot: false } }),
    version: installedVersion(),
    toolReleases: webToolReleases(),
    ...io,
  };
};
