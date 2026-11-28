import type { Runtime } from "../../ports/runtime.port";

/** Node.js: `node --version` against a package.json's `engines.node`. */
export const nodeRuntime: Runtime = {
  name: "Node.js",
  version: { command: "node", args: ["--version"] },
  rangeOf: ({ engines }) => {
    if (typeof engines !== "object" || engines === null) return undefined;
    const { node } = engines as Record<string, unknown>;
    return typeof node === "string" && node.trim() !== "" ? node : undefined;
  },
};
