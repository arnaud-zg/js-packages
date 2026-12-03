import type { Runtime } from "../../ports/runtime.port";

/** Where each version manager keeps Node.js versions: its own variable, else its default. */
const MANAGERS = {
  nvm: "${NVM_DIR:-~/.nvm}/versions/node/*/bin",
  fnm: "${FNM_DIR:-~/.local/share/fnm}/node-versions/*/installation/bin",
  volta: "${VOLTA_HOME:-~/.volta}/tools/image/node/*/bin",
  mise: "${MISE_DATA_DIR:-~/.local/share/mise}/installs/node/*/bin",
  asdf: "${ASDF_DATA_DIR:-~/.asdf}/installs/nodejs/*/bin",
  n: "${N_PREFIX:-/usr/local}/n/versions/node/*/bin",
};

export interface NodeRuntimeOptions {
  /**
   * Folders holding other Node.js versions, one per `*`, such as `["~/tools/node/*"]` (its `bin`
   * is used): looked in before where nvm, fnm, volta, mise, asdf and n keep theirs.
   */
  versions?: readonly string[];
}

/**
 * Node.js: `node --version` against each package.json's `engines.node`. When the one on PATH does
 * not fit, the release builds with the newest installed version that does.
 */
export const nodeRuntime = ({ versions = [] }: NodeRuntimeOptions = {}): Runtime => {
  if (versions.some((dir) => dir.split("*").length !== 2)) {
    throw new Error(
      'nodeRuntime versions are folders with one * for the version, such as "~/tools/node/*"',
    );
  }
  return {
    name: "Node.js",
    version: { command: "node", args: ["--version"] },
    rangeOf: ({ engines }) => {
      if (typeof engines !== "object" || engines === null) return undefined;
      const { node } = engines as Record<string, unknown>;
      return typeof node === "string" && node.trim() !== "" ? node : undefined;
    },
    installs: [...versions, ...Object.values(MANAGERS)],
  };
};
