import { defineQuest, z } from "maturity-score/plugin";

import type { Author } from "./github";
import { isBot, list, resolveRepo } from "./github";

/**
 * Has friends: `min` people other than the owner, the `maintainers` and bots, who opened an issue
 * labelled `pkg: <name>` or wrote a commit in one of the subject's folders.
 */
export const outsidePeople = defineQuest({
  options: z.object({
    min: z.number().int().min(1).default(5).describe("Outside people needed"),
    maintainers: z
      .array(z.string())
      .default([])
      .describe("GitHub logins that never count, besides the owner"),
    packageLabel: z.string().default("pkg: ").describe("Prefix of the label naming a package"),
    repo: z
      .string()
      .optional()
      .describe("owner/name; default: GITHUB_REPOSITORY or the origin remote"),
    api: z.string().url().default("https://api.github.com"),
  }),
  check: async (subject, { min, maintainers, packageLabel, repo, api }, context) => {
    const at = await resolveRepo(repo, context);
    const insiders = new Set(
      [at.split("/")[0], ...maintainers].map((login) => login?.toLowerCase()),
    );
    const [issues, commits] = await Promise.all([
      Promise.all(
        subject.names.map((name) =>
          list<{ user: Author | null }>(
            `/repos/${at}/issues?state=all&labels=${encodeURIComponent(`${packageLabel}${name}`)}`,
            context,
            api,
          ),
        ),
      ),
      Promise.all(
        (subject.dirs ?? []).map((dir) =>
          list<{ author: Author | null }>(
            `/repos/${at}/commits?path=${encodeURIComponent(dir)}`,
            context,
            api,
          ),
        ),
      ),
    ]);
    const authors = [
      ...issues.flat().map((issue) => issue.user),
      ...commits.flat().map((commit) => commit.author),
    ];
    const people = [
      ...new Set(
        authors
          .filter((author): author is Author => author !== null && !isBot(author))
          .map((author) => author.login)
          .filter((login) => !insiders.has(login.toLowerCase())),
      ),
    ].sort();
    const named = people.length > 0 ? `: ${people.slice(0, 5).join(", ")}` : "";
    return people.length >= min
      ? { met: true, evidence: `${people.length} outside people${named}` }
      : { met: false, evidence: `${people.length} of ${min} outside people${named}` };
  },
});
