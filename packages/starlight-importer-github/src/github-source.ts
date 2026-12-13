// Docs as written for GitHub, in a repository laid out the doc-compass way: `doc-compass.json` lists
// the docs folders, `packages/<name>/README.md` is each one's overview, and every published
// `packages/<name>-<plugin>` is one of its plugins.
import fs from "node:fs";
import path from "node:path";
import type { DocPage, DocSource, Entry, SourceOptions } from "starlight-importer";

export interface GitHubSourceOptions extends SourceOptions {
  /** `owner/name`. Unset: read from the `repository` field of the root package.json. */
  repo?: string;
  /** Where "Edit page" opens a file. Default: `main`. */
  editBranch?: string;
}

const COMPASS = "doc-compass.json";
const posix = path.posix;

const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(file, "utf8"));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const toPosix = (file: string) => file.split(path.sep).join("/");

/** `owner/name` from `git+https://github.com/owner/name.git`, or from `{ "url": ... }`. */
const repoOf = (root: string): string => {
  const manifest = path.join(root, "package.json");
  const field = fs.existsSync(manifest)
    ? (readJson(manifest) as { repository?: unknown }).repository
    : undefined;
  const url = isRecord(field) ? field.url : field;
  const found =
    typeof url === "string"
      ? (/github\.com[/:]([^/]+\/[^/#]+?)(?:\.git)?(?:#.*)?$/.exec(url) ??
          /^(?:github:)?([\w.-]+\/[\w.-]+)$/.exec(url))?.[1]
      : undefined;
  if (!found) {
    throw new Error(
      `${manifest} has no GitHub repository field: add "repository": "github:owner/name", or pass repo`,
    );
  }
  return found;
};

/** `decisions/ADR-001-x.md` becomes `decisions/adr-001-x.md`, a README its folder's index. */
const outName = (relative: string) => {
  const lower = relative.toLowerCase();
  return lower.endsWith("readme.md") ? `${lower.slice(0, -"readme.md".length)}index.md` : lower;
};

/** A GitHub repository's docs, read from its checkout at `root`. */
export const source = ({
  root,
  ref = "main",
  repo,
  editBranch = "main",
}: GitHubSourceOptions): DocSource => {
  const owner = repo ?? repoOf(root);
  const github = `https://github.com/${owner}`;
  const own = new RegExp(
    `^${github.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/(?:blob|tree)/[^/]+/([^#?]+)(#.*)?$`,
  );
  const at = (file: string) => path.join(root, file);

  const folders = (): string[] => {
    const compass = readJson(at(COMPASS));
    const docs = isRecord(compass) && Array.isArray(compass.docs) ? compass.docs : [];
    return docs.flatMap((entry) =>
      isRecord(entry) && typeof entry.folder === "string" ? [entry.folder] : [],
    );
  };

  const markdownIn = (folder: string): string[] =>
    !fs.existsSync(at(folder))
      ? []
      : fs
          .readdirSync(at(folder), { withFileTypes: true, recursive: true })
          .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
          .map((entry) => toPosix(path.relative(root, path.join(entry.parentPath, entry.name))))
          .sort();

  const isPublished = (folder: string) => {
    const manifest = at(`${folder}/package.json`);
    return (
      !fs.existsSync(manifest) || (readJson(manifest) as { private?: unknown }).private !== true
    );
  };

  return {
    name: "github",
    groups: () => folders().map((folder) => posix.basename(folder)),
    pages: (only) => {
      const pages: DocPage[] = [{ file: "docs/README.md", out: "index.md", kind: "home" }];
      const packages = fs.existsSync(at("packages")) ? fs.readdirSync(at("packages")).sort() : [];
      for (const folder of folders()) {
        const group = posix.basename(folder);
        if (only && !only.has(group)) continue;
        const overview = `packages/${group}/README.md`;
        if (fs.existsSync(at(overview))) {
          pages.push({ file: overview, out: `${group}/index.md`, group, kind: "overview" });
        }
        for (const file of markdownIn(folder)) {
          const out = `${group}/${outName(posix.relative(folder, file))}`;
          pages.push({ file, out, group, kind: "page" });
        }
        for (const name of packages.filter((name) => name.startsWith(`${group}-`))) {
          const readme = `packages/${name}/README.md`;
          if (!fs.existsSync(at(readme)) || !isPublished(`packages/${name}`)) continue;
          const out = `${group}/plugins/${name.slice(group.length + 1)}.md`;
          pages.push({ file: readme, out, group, kind: "plugin" });
        }
      }
      return pages;
    },
    read: (file) => fs.readFileSync(at(file), "utf8"),
    entry: (file): Entry | undefined => {
      if (!fs.existsSync(at(file))) return undefined;
      return fs.statSync(at(file)).isDirectory() ? "folder" : "file";
    },
    list: (folder) => fs.readdirSync(at(folder)),
    address: (file, as, hash) => {
      if (as === "image") return `https://raw.githubusercontent.com/${owner}/${ref}/${file}`;
      return `${github}/${as === "folder" ? "tree" : "blob"}/${ref}/${file}${hash}`;
    },
    editAddress: (file) => `${github}/edit/${editBranch}/${file}`,
    pathOf: (url) => {
      const match = own.exec(url);
      return match ? { file: match[1] ?? "", hash: match[2] ?? "" } : undefined;
    },
  };
};
