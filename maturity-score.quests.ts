// The quests only this repository's maturity game plays, beside maturity-score.config.ts: each
// answers one question a user asks before installing a package. Loaded by Node as it is, so only
// erasable TypeScript here, and imports keep their extension.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { QuestAnswer, QuestContext } from "maturity-score/plugin";
import { defineQuest, z } from "maturity-score/plugin";

const TEST = /\.test\.tsx?$/;

/** Every file and folder under `dir`, relative to it; none when it does not exist. */
const filesIn = async (dir: string): Promise<string[]> =>
  readdir(dir, { recursive: true }).catch(() => []);

/**
 * Works from the README: the lead package has an `examples/` folder, and a test in its `src/` names
 * it, so the example a reader pastes is the one the tests run.
 */
export const worksFromReadme = defineQuest({
  options: z.object({}),
  check: async (subject, _options, { cwd }) => {
    const lead = subject.dirs?.[0];
    if (lead === undefined) return { met: false, evidence: "no folder to look in" };
    const root = join(cwd, lead);
    if ((await filesIn(join(root, "examples"))).length === 0)
      return { met: false, evidence: `add an examples/ folder to ${lead}` };
    const tests = (await filesIn(join(root, "src"))).filter((file) => TEST.test(file)).sort();
    for (const file of tests) {
      if ((await readFile(join(root, "src", file), "utf8")).includes("examples"))
        return { met: true, evidence: `examples/ run by src/${file}` };
    }
    return { met: false, evidence: `add a test in ${lead}/src that runs examples/` };
  },
});

interface Manifest {
  engines?: { node?: string };
  peerDependencies?: Record<string, string>;
}

/**
 * Says where it runs: the lead package's `package.json` declares the Node version it needs, or the
 * packages it runs inside (`peerDependencies`), so a reader knows before installing.
 */
export const saysWhereItRuns = defineQuest({
  options: z.object({}),
  check: async (subject, _options, { cwd }) => {
    const lead = subject.dirs?.[0];
    if (lead === undefined) return { met: false, evidence: "no folder to look in" };
    const manifest = JSON.parse(
      await readFile(join(cwd, lead, "package.json"), "utf8"),
    ) as Manifest;
    const declared = [
      ...(manifest.engines?.node ? [`node ${manifest.engines.node}`] : []),
      ...Object.keys(manifest.peerDependencies ?? {}),
    ];
    return declared.length > 0
      ? { met: true, evidence: `runs on ${declared.join(", ")}` }
      : { met: false, evidence: "add engines.node or peerDependencies to its package.json" };
  },
});

const DAY = 86_400_000;
const day = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Used every day: on a typical day of the last `days`, the lead package gets `perDay` npm downloads
 * or more. A typical day is the middle one once the days are sorted, so a release-day spike from
 * mirrors and crawlers moves it by one day at most. A package npm does not know is not met.
 */
export const usedEveryDay = defineQuest({
  options: z.object({
    perDay: z.number().int().min(1).default(20).describe("Downloads needed on a typical day"),
    days: z.number().int().min(1).default(30).describe("Days looked at, up to yesterday"),
  }),
  check: async (subject, { perDay, days }, { now, fetch }) => {
    const name = subject.names[0] ?? subject.id;
    const range = `${day(new Date(now.getTime() - days * DAY))}:${day(new Date(now.getTime() - DAY))}`;
    const response = await fetch(`https://api.npmjs.org/downloads/range/${range}/${name}`);
    if (response.status === 404) return { met: false, evidence: "not on npm" };
    if (!response.ok) throw new Error(`npm answered ${response.status}`);
    const { downloads } = (await response.json()) as { downloads: { downloads: number }[] };
    const sorted = downloads.map((d) => d.downloads).sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length / 2)] ?? 0;
    const shown = `${typical.toLocaleString("en-US")} downloads on a typical day, last ${days} days`;
    return typical >= perDay
      ? { met: true, evidence: shown }
      : { met: false, evidence: `${shown}; needs ${perDay.toLocaleString("en-US")}` };
  },
});

interface Hit {
  /** The GitHub contents API address of the matching file. */
  url: string;
  repository: { full_name: string; private: boolean; owner: { login: string } };
}

const SECTIONS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;

type Dependencies = Partial<Record<(typeof SECTIONS)[number], Record<string, string>>>;

/** Whether this `package.json` text lists `name` as a dependency of any kind, not only names it. */
const dependsOn = (text: string, name: string): boolean => {
  try {
    const manifest = JSON.parse(text) as Dependencies;
    return SECTIONS.some((section) => manifest[section]?.[name] !== undefined);
  } catch {
    return false;
  }
};

/** GitHub refuses code searches sent all at once (429): a round sends them one after another. */
let searching: Promise<unknown> = Promise.resolve();
const oneAtATime = <T>(task: () => Promise<T>): Promise<T> => {
  const next = searching.then(task, task);
  searching = next.catch(() => undefined);
  return next;
};

/**
 * Used by other repos: `min` public GitHub repos, owned by none of `owners`, list the lead package
 * as a dependency in a `package.json`. Read from GitHub code search, which needs a token: a private
 * repo the token can see never counts, nor a repo that only shares the package's name.
 */
export const usedByOtherRepos = defineQuest({
  options: z.object({
    min: z.number().int().min(1).default(2).describe("Public repos needed"),
    owners: z
      .array(z.string())
      .default([])
      .describe("GitHub users and organizations whose repos never count: the maintainer's own"),
  }),
  check: (subject, options, context) =>
    oneAtATime(() => usedBy(subject.names[0] ?? subject.id, options, context)),
});

const usedBy = async (
  name: string,
  { min, owners }: { min: number; owners: string[] },
  { fetch, env }: QuestContext,
): Promise<QuestAnswer> => {
  const token = env.GITHUB_TOKEN ?? env.GH_TOKEN;
  if (!token) throw new Error("GitHub code search needs GITHUB_TOKEN");
  const headers = { accept: "application/vnd.github+json", authorization: `Bearer ${token}` };
  const query = encodeURIComponent(`"\\"${name}\\"" filename:package.json`);
  const search = await fetch(`https://api.github.com/search/code?q=${query}&per_page=100`, {
    headers,
  });
  if (!search.ok) throw new Error(`GitHub answered ${search.status}`);
  const insiders = new Set(owners.map((owner) => owner.toLowerCase()));
  const hits = ((await search.json()) as { items: Hit[] }).items.filter(
    (hit) => !hit.repository.private && !insiders.has(hit.repository.owner.login.toLowerCase()),
  );
  const repos = new Set<string>();
  for (const hit of hits) {
    if (repos.has(hit.repository.full_name)) continue;
    const file = await fetch(hit.url, { headers });
    if (!file.ok) throw new Error(`GitHub answered ${file.status}`);
    const { content } = (await file.json()) as { content: string };
    if (dependsOn(Buffer.from(content, "base64").toString("utf8"), name))
      repos.add(hit.repository.full_name);
  }
  const found = [...repos].sort();
  const named = found.length > 0 ? `: ${found.slice(0, 5).join(", ")}` : "";
  return found.length >= min
    ? { met: true, evidence: `${found.length} public repos use it${named}` }
    : { met: false, evidence: `${found.length} of ${min} public repos use it${named}` };
};
