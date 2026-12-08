import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";

import type { Subject } from "../../domain/subject";
import type { SubjectSource } from "../../ports/subject-source.port";

export interface WorkspacePackagesOptions {
  /**
   * Packages scored as one subject, by name or `@scope/*`: `{ shiplane: ["shiplane", "@shiplane/*"] }`.
   * The first name is the lead: its version and folder speak for the family.
   */
  families?: Record<string, string[]>;
  /** Package names never scored, such as a test harness. */
  ignore?: string[];
  /** Workspace folders, such as `packages/*`. Default: pnpm-workspace.yaml, else package.json `workspaces`. */
  patterns?: string[];
}

interface Manifest {
  name: string;
  version?: string;
  dir: string;
}

const matches = (pattern: string, name: string) =>
  pattern.endsWith("/*") ? name.startsWith(pattern.slice(0, -1)) : pattern === name;

const readJson = async (file: string): Promise<Record<string, unknown> | undefined> => {
  try {
    return JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
  } catch {
    return undefined;
  }
};

const workspacePatterns = async (cwd: string): Promise<string[]> => {
  try {
    const yaml = parse(await readFile(path.join(cwd, "pnpm-workspace.yaml"), "utf8")) as {
      packages?: string[];
    } | null;
    if (yaml?.packages) return yaml.packages;
  } catch {
    // no pnpm workspace: read package.json
  }
  const workspaces = (await readJson(path.join(cwd, "package.json")))?.workspaces;
  return Array.isArray(workspaces) ? (workspaces as string[]) : [];
};

/** `packages/*` lists each folder in `packages`; any other pattern is one folder. */
const folders = async (cwd: string, pattern: string): Promise<string[]> => {
  if (pattern.startsWith("!")) return [];
  if (!pattern.endsWith("/*")) return [pattern];
  const parent = pattern.slice(0, -2);
  const entries = await readdir(path.join(cwd, parent), { withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isDirectory()).map((entry) => `${parent}/${entry.name}`);
};

/** Every package of the workspace, private ones too; a family is one subject. */
export const workspacePackages =
  ({ families = {}, ignore = [], patterns }: WorkspacePackagesOptions = {}): SubjectSource =>
  async ({ cwd }) => {
    const dirs = (
      await Promise.all((patterns ?? (await workspacePatterns(cwd))).map((p) => folders(cwd, p)))
    ).flat();
    const manifests = (
      await Promise.all(
        dirs.map(async (dir): Promise<Manifest | undefined> => {
          const json = await readJson(path.join(cwd, dir, "package.json"));
          return typeof json?.name === "string"
            ? {
                name: json.name,
                version: typeof json.version === "string" ? json.version : undefined,
                dir,
              }
            : undefined;
        }),
      )
    ).filter(
      (manifest): manifest is Manifest => manifest !== undefined && !ignore.includes(manifest.name),
    );

    const familyOf = (name: string) =>
      Object.entries(families).find(([, members]) =>
        members.some((member) => matches(member, name)),
      )?.[0];

    const subjects = new Map<string, Manifest[]>();
    for (const manifest of manifests) {
      const id = familyOf(manifest.name) ?? manifest.name;
      subjects.set(id, [...(subjects.get(id) ?? []), manifest]);
    }

    return [...subjects].map(([id, members]): Subject => {
      const lead = families[id]?.[0];
      const sorted = [...members].sort((a, b) =>
        a.name === lead ? -1 : b.name === lead ? 1 : a.name.localeCompare(b.name),
      );
      const version = sorted[0]?.version;
      return {
        id,
        names: sorted.map((member) => member.name),
        ...(version === undefined ? {} : { version }),
        dirs: sorted.map((member) => member.dir),
      };
    });
  };
