import { defineQuest, monthsBefore, z } from "maturity-score/plugin";

import { list, resolveRepo } from "./github";

interface Issue {
  number: number;
  state: "open" | "closed";
  created_at: string;
  labels: { name: string }[];
  pull_request?: unknown;
}

/**
 * Bug free: no issue with every one of `labels` open, and none opened in the last `months`, among
 * the issues labelled `pkg: <name>` for one of the subject's names.
 */
export const githubIssues = defineQuest({
  options: z.object({
    labels: z
      .array(z.string())
      .min(1)
      .default(["bug", "priority: high"])
      .describe("What a serious bug carries"),
    months: z.number().int().min(1).default(3).describe("How recent an opened one counts"),
    packageLabel: z.string().default("pkg: ").describe("Prefix of the label naming a package"),
    repo: z
      .string()
      .optional()
      .describe("owner/name; default: GITHUB_REPOSITORY or the origin remote"),
    api: z.string().url().default("https://api.github.com"),
  }),
  check: async (subject, { labels, months, packageLabel, repo, api }, context) => {
    const at = await resolveRepo(repo, context);
    const issues = await list<Issue>(
      `/repos/${at}/issues?state=all&labels=${encodeURIComponent(labels.join(","))}`,
      context,
      api,
    );
    const mine = new Set(subject.names.map((name) => `${packageLabel}${name}`));
    const since = monthsBefore(context.now, months);
    const bugs = issues.filter(
      (issue) => !issue.pull_request && issue.labels.some((label) => mine.has(label.name)),
    );
    const open = bugs.find((issue) => issue.state === "open");
    if (open) return { met: false, evidence: `#${open.number} is open` };
    const recent = bugs.find((issue) => new Date(issue.created_at) >= since);
    if (recent)
      return { met: false, evidence: `#${recent.number} opened ${recent.created_at.slice(0, 10)}` };
    return { met: true, evidence: `no serious bug in ${months} months` };
  },
});
