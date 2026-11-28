/**
 * A runtime the builds run on, such as Node.js: how to ask the one on PATH for its version, and
 * where a package.json says which versions it needs. Bun, Deno or a toolchain later.
 */
export interface Runtime {
  /** As a person reads it: `Node.js`. */
  name: string;
  /** What prints the installed version, such as `node --version`. */
  version: { command: string; args: string[] };
  /** The semver range a package.json asks of it, such as `engines.node`; undefined when none. */
  rangeOf: (manifest: Readonly<Record<string, unknown>>) => string | undefined;
}
