import { readFile } from "node:fs/promises";
import path from "node:path";
import type { QuestContext, Subject } from "maturity-score/plugin";
import { compareVersions, defineQuest, monthsBefore, z } from "maturity-score/plugin";

interface Release {
  version: string;
  date: Date;
}

const day = (date: Date) => date.toISOString().slice(0, 10);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The subject's releases, oldest first, from its tags: `<prefix>@<version>`. */
const releases = async (prefix: string, { run }: QuestContext): Promise<Release[]> => {
  const out = await run("git", [
    "tag",
    "--list",
    `${prefix}@*`,
    "--format=%(creatordate:iso-strict) %(refname:short)",
  ]);
  return out
    .split("\n")
    .map((line) => line.trim().split(" "))
    .flatMap(([date, tag]) =>
      date && tag ? [{ version: tag.slice(prefix.length + 1), date: new Date(date) }] : [],
    )
    .sort((a, b) => a.date.getTime() - b.date.getTime());
};

/**
 * The versions a CHANGELOG marks breaking: an entry that starts `Breaking:`, or a major after
 * `1.0.0`. A changelog that cannot be read marks none.
 */
export const breakingVersions = (changelog: string): Set<string> => {
  const breaking = new Set<string>();
  for (const section of changelog.split(/^## /m).slice(1)) {
    const version = section.split("\n", 1)[0]?.trim() ?? "";
    const major = /^### Major Changes/m.test(section) && compareVersions(version, "1.0.0") >= 0;
    if (major || /\bBreaking:/.test(section)) breaking.add(version);
  }
  return breaking;
};

/**
 * Calm API: out for `outFor` months, with `minReleases` releases or more in the last `months`, none
 * breaking. Reads the release tags and the lead's `CHANGELOG.md`.
 */
export const changelog = defineQuest({
  options: z.object({
    outFor: z.number().int().min(0).default(3).describe("Months since the first release"),
    months: z.number().int().min(1).default(3).describe("The window releases are counted in"),
    minReleases: z.number().int().min(1).default(3).describe("Releases needed in the window"),
    tagPrefix: z
      .enum(["name", "folder"])
      .default("name")
      .describe("Tags start with the lead's package name, or with its folder's name"),
  }),
  check: async (subject: Subject, { outFor, months, minReleases, tagPrefix }, context) => {
    const lead = subject.names[0] ?? subject.id;
    const dir = subject.dirs?.[0];
    const prefix = tagPrefix === "folder" && dir ? path.basename(dir) : lead;
    const all = await releases(prefix, context);
    const first = all[0];
    if (first === undefined) return { met: false, evidence: "first release" };

    const outOn = new Date(first.date);
    outOn.setUTCMonth(outOn.getUTCMonth() + outFor);
    if (outOn > context.now)
      return { met: false, evidence: `out for ${outFor} months on ${day(outOn)}` };

    const since = monthsBefore(context.now, months);
    const recent = all.filter((release) => release.date >= since);
    const text = dir
      ? await readFile(path.join(context.cwd, dir, "CHANGELOG.md"), "utf8").catch(() => "")
      : "";
    const breaking = breakingVersions(text);
    const last = recent.filter((release) => breaking.has(release.version)).at(-1);
    if (last) {
      const calm = new Date(last.date);
      calm.setUTCMonth(calm.getUTCMonth() + months);
      return {
        met: false,
        evidence: `breaking ${last.version} on ${day(last.date)}: calm again on ${day(calm)}`,
      };
    }
    return recent.length >= minReleases
      ? {
          met: true,
          evidence: `${plural(recent.length, "release")} in ${months} months, none breaking`,
        }
      : {
          met: false,
          evidence: `${plural(minReleases - recent.length, "more release")} (${recent.length} in ${months} months)`,
        };
  },
});
