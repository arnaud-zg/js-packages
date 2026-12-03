import type { Runtime } from "../../ports/runtime.port";

/** Where each Node.js version manager keeps its versions: nvm, fnm, volta, mise, asdf, n. */
const MANAGERS: readonly string[] = [
  "$NVM_DIR/versions/node/*/bin",
  "$FNM_DIR/node-versions/*/installation/bin",
  "~/Library/Application Support/fnm/node-versions/*/installation/bin",
  "~/.local/share/fnm/node-versions/*/installation/bin",
  "$VOLTA_HOME/tools/image/node/*/bin",
  "~/.local/share/mise/installs/node/*/bin",
  "~/.asdf/installs/nodejs/*/bin",
  "/usr/local/n/versions/node/*/bin",
];

export interface NodeRuntimeOptions {
  /**
   * Folders holding other Node.js versions, one per `*`, such as `["~/tools/node/*"]` (its `bin`
   * is used): looked in before where nvm, fnm, volta, mise, asdf and n keep theirs. `false` never
   * switches: the release stops and says which version to use.
   */
  versions?: readonly string[] | false;
}

/**
 * Node.js: `node --version` against each package.json's `engines.node`. When the one on PATH does
 * not fit, the release builds with the newest installed version that does.
 */
export const nodeRuntime = ({ versions = [] }: NodeRuntimeOptions = {}): Runtime => {
  if (versions !== false && versions.some((dir) => dir.split("*").length !== 2)) {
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
    installs: versions === false ? [] : [...versions, ...MANAGERS],
  };
};
