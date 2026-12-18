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

const tokens = new WeakMap<QuestContext, Promise<string | undefined>>();

/**
 * GITHUB_TOKEN, else GH_TOKEN, else the token of the signed-in `gh` command; none when `gh` is
 * missing or signed out. Asked once per round.
 */
export const tokenOf = (context: QuestContext): Promise<string | undefined> => {
  const known =
    tokens.get(context) ??
    (async () =>
      context.env.GITHUB_TOKEN ??
      context.env.GH_TOKEN ??
      ((await context.run("gh", ["auth", "token"]).catch(() => "")).trim() || undefined))();
  tokens.set(context, known);
  return known;
};

const pages = async (path: string, context: QuestContext): Promise<unknown[]> => {
  const { fetch } = context;
  const token = await tokenOf(context);
  const headers: Record<string, string> = { accept: "application/vnd.github+json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const items: unknown[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const response = await fetch(
      `https://api.github.com${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
      { headers },
    );
    if (!response.ok)
      throw new Error(
        `GitHub answered ${response.status}${token ? "" : " (no token: run `gh auth login` or set GITHUB_TOKEN)"}`,
      );
    const batch = (await response.json()) as unknown[];
    items.push(...batch);
    if (batch.length < 100) break;
  }
  return items;
};

export const isBot = (author: Author) => author.type === "Bot" || author.login.endsWith("[bot]");
