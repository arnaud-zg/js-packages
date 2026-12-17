import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  BumpLevel,
  PlannedChangeset,
  ServiceAdapter,
  Shell,
  VersioningPort,
} from "shiplane/plugin";
import { readConfig } from "@changesets/config";
import { expandPatterns, workspacePatterns, z } from "shiplane/plugin";

import type { Headings } from "./thanks";
import { changesetText, packageOfLine } from "./changeset-text";
import { CHANGESET_REQUIREMENT } from "./changeset-tool";
import { placeNotes } from "./thanks";

export interface ChangesetsOptions {
  /**
   * What versions the repository: `changeset version` by default. One command, or a list of
   * commands run in order, such as a data refresh before `changeset version`; the first that fails
   * stops the release.
   */
  version?: VersionCommand | readonly VersionCommand[];
  /**
   * A template for each change's line, such as `lines.whatsChanged` or `"- {summary} ({pr})"`, with
   * `{summary}`, `{authors}` and `{pr}`. Needs @changesets/changelog-github: unset, or for a change
   * with no pull request, the line stays as changesets wrote it.
   */
  line?: string;
  /**
   * A template for the release's section that thanks its contributors once, such as
   * `presets.sentence` or `"{changes}\n\nThanks {contributors}!"`. Unset keeps changesets' own
   * `Thanks @x!` on each line.
   */
  thanks?: string;
  /**
   * What each bump's section is called, such as `headings.impact` (`Breaking changes`, `Features`,
   * `Fixes`) or your own `{ major, minor, patch }`. Unset keeps changesets' `Minor Changes`.
   */
  headings?: Headings;
}

const BumpSchema = z.enum(["major", "minor", "patch", "none"]);
const StatusPlanSchema = z.object({
  changesets: z.array(
    z.object({
      id: z.string(),
      summary: z.string(),
      releases: z.array(z.object({ name: z.string(), type: BumpSchema })),
    }),
  ),
  releases: z.array(
    z.object({
      name: z.string(),
      type: BumpSchema,
      oldVersion: z.string(),
      newVersion: z.string(),
      changesets: z.array(z.string()),
    }),
  ),
});
const PackageSchema = z.object({
  name: z.string(),
  dependencies: z.record(z.string(), z.string()).optional(),
  peerDependencies: z.record(z.string(), z.string()).optional(),
});

const ConfigSchema = z.looseObject({ ignore: z.array(z.string()).default([]) });

/** A command and its arguments, such as `["pnpm", "exec", "changeset", "version"]`. */
export type VersionCommand = readonly string[];

const DEFAULT_VERSION: VersionCommand = ["pnpm", "exec", "changeset", "version"];

/** The version option as the commands to run, in order: one command is a list of one. */
const versionSteps = (version: ChangesetsOptions["version"]): readonly VersionCommand[] => {
  if (version === undefined || version.length === 0) return [DEFAULT_VERSION];
  const isOneCommand = (value: typeof version): value is VersionCommand =>
    value.every((part: string | VersionCommand) => typeof part === "string");
  return isOneCommand(version) ? [version] : version;
};

const BUMP_AT_LINE_END = /(major|minor|patch)(\s*)$/;
const SMALLEST_FIRST: readonly string[] = ["patch", "minor", "major"];

/** A changeset's text with no line above `ceiling`; its summary stays as it was written. */
const cappedText = (text: string, ceiling: BumpLevel) => {
  const [before = "", frontmatter = "", ...rest] = text.split("---");
  const lines = frontmatter
    .split("\n")
    .map((line) =>
      line.replace(BUMP_AT_LINE_END, (bump: string, level: string, end: string) =>
        SMALLEST_FIRST.indexOf(level) > SMALLEST_FIRST.indexOf(ceiling) ? `${ceiling}${end}` : bump,
      ),
    );
  return [before, lines.join("\n"), ...rest].join("---");
};

const changesetsFiles = (
  root: string,
  shell: Shell,
  options: ChangesetsOptions,
): VersioningPort => {
  const dir = path.join(root, ".changeset");
  const fileOf = (id: string) => path.join(dir, `${id}.md`);
  const write = (changeset: PlannedChangeset) =>
    fs.writeFileSync(fileOf(changeset.id), changesetText(changeset));
  const workspacePackages = () =>
    expandPatterns(root, workspacePatterns(root)).flatMap((folder) => {
      const file = path.join(root, folder, "package.json");
      if (!fs.existsSync(file)) return [];
      const parsed = PackageSchema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
      return parsed.success ? [{ folder, pkg: parsed.data }] : [];
    });
  const pendingIds = () =>
    fs.existsSync(dir)
      ? fs
          .readdirSync(dir)
          .filter((file) => file.endsWith(".md") && file !== "README.md")
          .map((file) => file.slice(0, -3))
      : [];

  /** Leaves only what ships in `.changeset`; the returned function puts the held files back. */
  const holdBack = (held: readonly PlannedChangeset[]) => {
    const originals = new Map(held.map(({ id }) => [id, fs.readFileSync(fileOf(id), "utf8")]));
    held.forEach(({ id, releases }) => {
      const original = originals.get(id) ?? "";
      const [, frontmatter = "", ...rest] = original.split("---");
      const waiting = new Set(releases.map(({ name }) => name));
      const shipping = frontmatter.split("\n").filter((line) => {
        const name = packageOfLine(line);
        return name !== undefined && !waiting.has(name);
      });
      if (shipping.length === 0) fs.rmSync(fileOf(id));
      else fs.writeFileSync(fileOf(id), `---\n${shipping.join("\n")}\n---${rest.join("---")}`);
    });
    return () => originals.forEach((text, id) => fs.writeFileSync(fileOf(id), text));
  };

  /** The changelogs as they are; the returned function shapes the notes in those that changed. */
  const shapeNotes = () => {
    const { line, thanks, headings } = options;
    if (line === undefined && thanks === undefined && headings === undefined) {
      return () => undefined;
    }
    const files = workspacePackages().map(({ folder }) => path.join(root, folder, "CHANGELOG.md"));
    const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");
    const before = new Map(files.map((file) => [file, read(file)]));
    return () =>
      before.forEach((text, file) => {
        const now = read(file);
        if (now && now !== text)
          fs.writeFileSync(file, placeNotes(now, { line, thanks, headings }));
      });
  };

  /** Rewrites what ships to `ceiling` at most; the returned function puts the files back. */
  const capAt = (ceiling: BumpLevel | undefined) => {
    if (!ceiling) return () => undefined;
    const originals = new Map(pendingIds().map((id) => [id, fs.readFileSync(fileOf(id), "utf8")]));
    originals.forEach((text, id) => fs.writeFileSync(fileOf(id), cappedText(text, ceiling)));
    return () => originals.forEach((text, id) => fs.writeFileSync(fileOf(id), text));
  };

  /** Has changesets ignore `packages` too; the returned function puts its config back. */
  const ignoring = (packages: readonly string[]) => {
    if (packages.length === 0) return () => undefined;
    const file = path.join(dir, "config.json");
    const original = fs.readFileSync(file, "utf8");
    const config = ConfigSchema.parse(JSON.parse(original));
    const ignore = [...new Set([...config.ignore, ...packages])];
    fs.writeFileSync(file, JSON.stringify({ ...config, ignore }, null, 2));
    return () => fs.writeFileSync(file, original);
  };

  return {
    pending: () =>
      Promise.resolve(
        pendingIds().map((id) => ({ id, text: fs.readFileSync(fileOf(id), "utf8") })),
      ),
    // changeset status computes every move, dependents included, without writing anything. What
    // the release adds, holds back and caps lasts only for the time of the call.
    plan: async (added, held, ceiling, behind = []) => {
      // Its own folder per call, so two plans never read or remove each other's answer.
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), "release-status-"));
      const output = path.join(folder, "status.json");
      added.forEach(write);
      const restore = holdBack(held);
      const uncap = capAt(ceiling);
      const unignore = ignoring(behind);
      try {
        // changeset status writes nothing and exits 1 when no changeset is left.
        if (pendingIds().length === 0) return { changesets: [], releases: [] };
        const args = ["exec", "changeset", "status", `--output=${output}`];
        const { status, stdout, stderr } = await shell.capture("pnpm", args, { cwd: root });
        if (status !== 0) {
          // changesets prints its own errors on stdout, with their stack below.
          const [, said = stderr.trim()] = /^Error: (.+)$/m.exec(stdout) ?? [];
          throw new Error(`pnpm exec changeset status exited with ${String(status)}: ${said}`);
        }
        return StatusPlanSchema.parse(JSON.parse(fs.readFileSync(output, "utf8")));
      } finally {
        unignore();
        uncap();
        restore();
        added.forEach(({ id }) => fs.rmSync(fileOf(id), { force: true }));
        fs.rmSync(folder, { recursive: true, force: true });
      }
    },
    apply: async (added, held, ceiling, behind = []) => {
      added.forEach(write);
      const restore = holdBack(held);
      const uncap = capAt(ceiling);
      const unignore = ignoring(behind);
      try {
        const steps = versionSteps(options.version);
        // A GitHub changelog asks GitHub who wrote each change: gh's sign-in answers it.
        const token = shell.env("GITHUB_TOKEN")
          ? undefined
          : (await shell.capture("gh", ["auth", "token"])).stdout.trim();
        const shape = shapeNotes();
        for (const [index, [command = "pnpm", ...args]] of steps.entries()) {
          const status = await shell.attach(command, args, {
            cwd: root,
            ...(token ? { env: { GITHUB_TOKEN: token } } : {}),
          });
          if (status === 0) continue;
          const which = steps.length > 1 ? `version step ${index + 1} of ${steps.length} (` : "";
          const close = which ? ")" : "";
          throw new Error(`${which}${[command, ...args].join(" ")}${close} exited with ${status}`);
        }
        shape();
      } catch (error) {
        // Versioning consumes what it caps; had it failed, the undo goes back to main with these.
        uncap();
        added.forEach(({ id }) => fs.rmSync(fileOf(id), { force: true }));
        throw error;
      } finally {
        unignore();
        restore();
      }
      // A held changeset that also named a released unit keeps only its waiting lines.
      held.forEach(write);
    },
    write: (changeset) => {
      write(changeset);
      return Promise.resolve();
    },
    dependencies: () => {
      const packages = workspacePackages().map(({ pkg }) => pkg);
      const names = new Set(packages.map(({ name }) => name));
      // Only runtime dependencies move a dependent's version.
      return Promise.resolve(
        Object.fromEntries(
          packages.map((pkg) => [
            pkg.name,
            Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies }).filter((dep) =>
              names.has(dep),
            ),
          ]),
        ),
      );
    },
    // changesets' own reading: `@shiplane/*` in `fixed` comes back as the package names it matches.
    fixedGroups: async () => {
      try {
        return (await readConfig(root)).config?.fixed ?? [];
      } catch {
        return [];
      }
    },
    folders: () =>
      Promise.resolve(
        Object.fromEntries(workspacePackages().map(({ folder, pkg }) => [pkg.name, folder])),
      ),
    nextChange: "pnpm changeset",
    changesetFile: (id) => path.posix.join(".changeset", `${id}.md`),
    changelogFile: (folder) => path.posix.join(folder, "CHANGELOG.md"),
  };
};

export type ChangesetsVersioningAdapter = ServiceAdapter<VersioningPort>;

/** Versioning from `.changeset` files, through the changesets CLI. */
export const changesetsVersioning = (
  options: ChangesetsOptions = {},
): ChangesetsVersioningAdapter => ({
  name: "changesets",
  options,
  requirements: () => [CHANGESET_REQUIREMENT],
  create: ({ root, shell }) => changesetsFiles(root, shell, options),
});
