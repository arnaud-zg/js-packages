import path from "node:path";

import type { FolderView } from "../ports/delivery.port";
import type { Files } from "../ports/files.port";
import type { FlowChoice, FlowPort, ModuleEntry } from "./setupFiles";
import { UNIT_FILES } from "./config/readUnitFile";
import { workspacePatterns } from "./config/workspaceFolders";
import { YAML_CONFIG_FILE } from "./config/yamlDeclaration";
import {
  addToConfig,
  CONFIG_FILE,
  DEFAULT_FLOW,
  folderView,
  renderConfig,
  withReleasePath,
} from "./setupFiles";
import { addToYamlConfig, renderYamlConfig, withYamlReleasePath } from "./setupYaml";

/** A file setup writes: its text, and whether it is new. */
export interface Write {
  file: string;
  text: string;
  created: boolean;
  /** Why setup writes it, said beside it when that is not plain from the file. */
  reason?: string;
}

/** The folders among `dirs` with a manifest and no unit file yet. */
export const unplacedFolders = (files: Files, dirs: readonly string[]): FolderView[] =>
  dirs
    .filter((dir) => dir !== "." && files.exists(path.posix.join(dir, "package.json")))
    .filter((dir) => !UNIT_FILES.some((name) => files.exists(path.posix.join(dir, name))))
    .map((dir) => folderView(files, dir));

/** The config: written whole the first time, else the new modules added to the one there. */
export const configWrites = (
  files: Files,
  {
    existing,
    entries,
    pkg,
    flow,
    patterns,
    yaml,
    path: environments,
  }: {
    existing: boolean;
    entries: readonly ModuleEntry[];
    pkg: string;
    flow: Record<FlowPort, FlowChoice> | null;
    patterns: string[] | null;
    /** Set when the config is, or is to be, shiplane.yml. */
    yaml: boolean;
    /** The environments to write, when the config does not name any and an app needs them. */
    path: readonly string[] | null;
  },
): Write[] => {
  const file = yaml ? YAML_CONFIG_FILE : CONFIG_FILE;
  if (!existing) {
    const units =
      patterns && patterns.join() !== workspacePatterns(files).join() ? patterns : undefined;
    const text = yaml
      ? renderYamlConfig(entries, flow ?? DEFAULT_FLOW, units, environments)
      : renderConfig(entries, pkg, flow ?? DEFAULT_FLOW, units, environments);
    return [{ file, text, created: true }];
  }
  if (entries.length === 0 && !environments) return [];
  const before = files.read(file) ?? "";
  const add = (text: string, entry: ModuleEntry) =>
    (yaml ? addToYamlConfig(text, entry) : addToConfig(text, entry, pkg)) ?? text;
  const added = entries.reduce(add, before);
  const named =
    environments &&
    (yaml ? withYamlReleasePath(added, environments) : withReleasePath(added, environments));
  return [{ file, text: named ?? added, created: false }];
};
