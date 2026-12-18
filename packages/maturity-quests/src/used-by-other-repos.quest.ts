import type { QuestAnswer, QuestContext } from "maturity-score/plugin";
import { defineQuest, z } from "maturity-score/plugin";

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

type Manifest = Partial<Record<(typeof SECTIONS)[number], Record<string, string>>>;

/** Whether this `package.json` text lists `name` as a dependency of any kind, not only names it. */
const dependsOn = (text: string, name: string): boolean => {
  try {
    const manifest = JSON.parse(text) as Manifest;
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
