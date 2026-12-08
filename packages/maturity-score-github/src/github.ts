import type { QuestContext } from "maturity-score/plugin";

export interface GitHubOptions {
  /** `owner/name`. Default: GITHUB_REPOSITORY, else the `origin` remote. */
  repo?: string;
  api?: string;
}

export interface Author {
  login: string;
  type?: string;
}

/** `owner/name` from an https or ssh GitHub remote. */
export const repoOf = (remote: string): string | undefined =>
  /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\s*$/.exec(remote)?.[1];

export const resolveRepo = async (
  repo: string | undefined,
  { env, run }: QuestContext,
): Promise<string> => {
  const found =
    repo ?? env.GITHUB_REPOSITORY ?? repoOf(await run("git", ["remote", "get-url", "origin"]));
  if (!found) throw new Error("no GitHub repository: set `repo` or GITHUB_REPOSITORY");
  return found;
};

/** Every page of a GitHub list, 100 at a time, up to 1,000 items. */
export const list = async <T>(
  path: string,
  { fetch, env }: QuestContext,
  api = "https://api.github.com",
): Promise<T[]> => {
  const token = env.GITHUB_TOKEN ?? env.GH_TOKEN;
  const headers: Record<string, string> = { accept: "application/vnd.github+json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const items: T[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const response = await fetch(
      `${api}${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
      { headers },
    );
    if (!response.ok)
      throw new Error(`GitHub answered ${response.status}${token ? "" : " (no GITHUB_TOKEN)"}`);
    const batch = (await response.json()) as T[];
    items.push(...batch);
    if (batch.length < 100) break;
  }
  return items;
};

export const isBot = (author: Author) => author.type === "Bot" || author.login.endsWith("[bot]");
