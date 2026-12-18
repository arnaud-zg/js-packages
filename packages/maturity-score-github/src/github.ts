import type { QuestContext } from "maturity-score/plugin";

export interface GitHubOptions {
  /** `owner/name`. Default: GITHUB_REPOSITORY, else the remote the game's version control reads. */
  repo?: string;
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
  { env, versionControl }: QuestContext,
): Promise<string> => {
  const found = repo ?? env.GITHUB_REPOSITORY ?? repoOf((await versionControl.remoteUrl()) ?? "");
  if (!found) throw new Error("no GitHub repository: set `repo` or GITHUB_REPOSITORY");
  return found;
};

/** One round shares a context: each list is asked once per round, however many subjects ask it. */
const asked = new WeakMap<QuestContext, Map<string, Promise<unknown[]>>>();

/** Every page of a GitHub list, 100 at a time, up to 1,000 items, once per round. */
export const list = <T>(path: string, context: QuestContext): Promise<T[]> => {
  const round = asked.get(context) ?? new Map<string, Promise<unknown[]>>();
  asked.set(context, round);
  const known = round.get(path) ?? pages(path, context);
  round.set(path, known);
  return known as Promise<T[]>;
};

const pages = async (path: string, { fetch, env }: QuestContext): Promise<unknown[]> => {
  const token = env.GITHUB_TOKEN ?? env.GH_TOKEN;
  const headers: Record<string, string> = { accept: "application/vnd.github+json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const items: unknown[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const response = await fetch(
      `https://api.github.com${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
      { headers },
    );
    if (!response.ok)
      throw new Error(`GitHub answered ${response.status}${token ? "" : " (no GITHUB_TOKEN)"}`);
    const batch = (await response.json()) as unknown[];
    items.push(...batch);
    if (batch.length < 100) break;
  }
  return items;
};

export const isBot = (author: Author) => author.type === "Bot" || author.login.endsWith("[bot]");
