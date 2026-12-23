import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Every, RoundSchedule } from "maturity-score/plugin";

const FILE = ".github/workflows/maturity-score.yml";

/** Never on the hour, when GitHub delays or drops scheduled runs. */
const CRONS: Record<Every, { cron: string; when: string }> = {
  daily: { cron: "23 6 * * *", when: "every day, 06:23 UTC" },
  weekly: { cron: "23 6 * * 0", when: "every Sunday, 06:23 UTC" },
  monthly: { cron: "23 6 1 * *", when: "the 1st of each month, 06:23 UTC" },
};

const CRON_LINE = /^(\s*-\s*cron:\s*)(["']?)([^"'#\n]+)\2.*$/m;

const cronLine = (every: Every) =>
  `"${CRONS[every].cron}" # ${every}; to change it: maturity-score setup`;

/** `maturity-score pr` on a schedule, then its merge. The action is pinned: Renovate can move it. */
const workflow = (
  every: Every,
) => `# Refreshes the maturity badges: plays a round, then merges its pull request.
# Written by \`maturity-score setup\`; yours to edit. Delete this file to stop it.
name: Maturity score

on:
  schedule:
    - cron: ${cronLine(every)}
  workflow_dispatch:

permissions:
  contents: write # pushes the round's branch, and merges it
  pull-requests: write
  issues: read # the GitHub quests

concurrency:
  group: maturity-score
  cancel-in-progress: false

jobs:
  refresh:
    name: Refresh the badges
    runs-on: ubuntu-26.04
    env:
      GH_TOKEN: \${{ github.token }}
    steps:
      - name: Download the repository
        uses: actions/checkout@v5
        with:
          fetch-depth: 0 # quests read the release tags
      - name: Install the project
        id: project
        uses: arnaud-zg/js-packages/.github/actions/setup-node-project@cb6d55c668003b9b75b4f6bc75ca8a2f19317221 # shiplane@0.6.0-rc.37
      - name: Play a round, then merge its pull request
        shell: bash
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git config core.hooksPath /dev/null # your git hooks are for people
          result=$(\${{ steps.project.outputs.exec }} maturity-score pr | tail -n 1)
          echo "$result"
          if [[ "$result" == https://* ]]; then gh pr merge "$result" --squash; fi
`;

/** The schedule of the repository in `cwd`, a GitHub Actions workflow. `repo` is `owner/name`. */
export const workflowSchedule = async (cwd: string, repo: string): Promise<RoundSchedule> => {
  const file = path.join(cwd, FILE);
  const before = await readFile(file, "utf8").catch(() => undefined);
  if (before === undefined)
    return {
      set: async (every) => {
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, workflow(every));
        return `Wrote ${FILE}: ${CRONS[every].when}, once it is on your default branch.
Last step: tick "Allow GitHub Actions to create and approve pull requests"
https://github.com/${repo}/settings/actions`;
      },
    };

  const cron = CRON_LINE.exec(before)?.[3]?.trim();
  const known = (Object.keys(CRONS) as Every[]).find((every) => CRONS[every].cron === cron);
  return {
    current: known ?? "custom",
    // Only its schedule changes: the rest of the file may be the person's own.
    set: async (every) => {
      if (cron === undefined)
        throw new Error(`${FILE} has no \`- cron:\` line to change: add one, or delete the file`);
      await writeFile(
        file,
        before.replace(CRON_LINE, (_, start: string) => `${start}${cronLine(every)}`),
      );
      return `Updated ${FILE}: ${CRONS[every].when}.`;
    },
  };
};
