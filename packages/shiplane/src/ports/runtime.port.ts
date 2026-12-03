/**
 * A runtime the builds run on, such as Node.js: how to ask the one on PATH for its version, where
 * a package.json says which versions it needs, and where other versions are installed. One adapter
 * per language: Node.js today; Bun, Deno, Python or a toolchain each add their own.
 */
export interface Runtime {
  /** As a person reads it: `Node.js`. */
  name: string;
  /** What prints the installed version, such as `node --version`. */
  version: { command: string; args: string[] };
  /** The semver range a package.json asks of it, such as `engines.node`; undefined when none. */
  rangeOf: (manifest: Readonly<Record<string, unknown>>) => string | undefined;
  /**
   * Folders where other versions are installed, one version per `*`, such as
   * `$NVM_DIR/versions/node/*` + `/bin`: when the one on PATH does not fit, the release puts the
   * newest that does first on PATH. `~` is the home folder, `$NAME` a variable and `${NAME:-default}`
   * one with a default; an unset one without a default skips the line. Nothing after the `*` means its `bin`. Empty: never switch.
   */
  installs: readonly string[];
}
