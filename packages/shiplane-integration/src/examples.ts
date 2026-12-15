import fs from "node:fs";
import path from "node:path";
import type { ConsumerRepository } from "shiplane/testing";
import { consumerRepository } from "shiplane/testing";

import { PLUGINS, resolved } from "./aliases";

export const REPOSITORY_ROOT = path.resolve(import.meta.dirname, "../../..");

const folderOf = (name: string) => path.dirname(resolved(`${name}/package.json`));

/** Every plugin, linked as `pnpm add` installs it, and the changesets CLI the versioning runs. */
const INSTALLED: Record<string, string> = {
  ...Object.fromEntries(
    PLUGINS.map((plugin) => [`@shiplane/${plugin}`, folderOf(`@shiplane/${plugin}`)]),
  ),
  "@changesets/cli": path.join(REPOSITORY_ROOT, "node_modules", "@changesets", "cli"),
};

/** Each file of a folder, by its path inside it. */
export const filesOf = (folder: string): Record<string, string> =>
  Object.fromEntries(
    fs
      .readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((file) => fs.statSync(path.join(folder, file)).isFile())
      .map((file) => [
        file.split(path.sep).join("/"),
        fs.readFileSync(path.join(folder, file), "utf8"),
      ]),
  );

/** A consumer repository made of an example folder, every plugin installed. */
export const exampleRepository = (
  folder: string,
  { branch, files = {} }: { branch?: string; files?: Record<string, string> } = {},
): ConsumerRepository =>
  withChangesetsCli(
    consumerRepository({
      files: { ...filesOf(path.join(REPOSITORY_ROOT, folder)), ...files },
      packages: INSTALLED,
      ...(branch ? { branch } : {}),
    }),
  );

const script = (file: string, lines: readonly string[]) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, ["#!/bin/sh", ...lines, ""].join("\n"), { mode: 0o755 });
};

/** The command a repository that versions with changesets runs, where its install links it. */
const withChangesetsCli = (repository: ConsumerRepository) => {
  script(path.join(repository.root, "node_modules/.bin/changeset"), [
    `exec "${path.join(REPOSITORY_ROOT, "node_modules/.bin/changeset")}" "$@"`,
  ]);
  return repository;
};

/** GitHub for a repository that never shipped: no deployment, no pull request, no run. */
export const neverShipped = (repository: ConsumerRepository) =>
  script(path.join(repository.root, "../bin/gh"), [
    'case "$*" in',
    `  *deployments*) echo '{"data":{"repository":{}}}' ;;`,
    "  *list*) echo '[]' ;;",
    '  *) echo "gh: offline in this repository" >&2; exit 1 ;;',
    "esac",
  ]);

/** A consumer repository of these files only, every plugin installed. */
export const installedRepository = (files: Record<string, string>): ConsumerRepository =>
  consumerRepository({ files, packages: INSTALLED });

/** Output as a page quotes it: no blank lines around it, no spaces at the end of a line. */
export const quoted = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/^\n+|\n+$/g, "");
