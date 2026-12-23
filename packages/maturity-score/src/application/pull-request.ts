import type { Board } from "../ports/output.port";
import type { PullRequests } from "../ports/pull-request.port";
import type { VersionControl } from "../ports/version-control.port";
import { badgeText } from "../adapters/outputs/badge-svg.output";

export interface RoundPullRequest {
  /** The folder the round writes, from the repository root. */
  folder: string;
  now: Date;
  /** Plays the round and writes the folder. */
  play: () => Promise<Board>;
  versionControl: VersionControl;
  pullRequests: PullRequests;
}

/** `chore/maturity-score-2026-12-18-140509`: down to the second, so a day can hold several rounds. */
const branchName = (now: Date) =>
  `chore/maturity-score-${now.toISOString().slice(0, 19).replace("T", "-").replaceAll(":", "")}`;

/** A branch `branchName` made, never one a person named alike. */
const isRound = (head: string) => /^chore\/maturity-score-\d{4}-\d{2}-\d{2}-\d{6}$/.test(head);

/** What the pull request says: what changes, then each subject's level and XP. */
const bodyOf = (board: Board, folder: string) => {
  const rows = board.rows.map((row) => `| ${row.id} | ${badgeText(row).join(" | ")} |`);
  return `A round of maturity-score: only \`${folder}/\` changes.

| Subject | Level | XP |
| ------- | ----- | -- |
${rows.join("\n")}
`;
};

/**
 * Plays a round and opens a pull request of its folder alone, against the branch checked out. One
 * left open by an earlier round is updated instead.
 * Answers the pull request's URL, or `undefined` when the round changed no file.
 */
export const openRoundPullRequest = async ({
  folder,
  now,
  play,
  versionControl,
  pullRequests,
}: RoundPullRequest): Promise<string | undefined> => {
  const { changes, currentBranch, pushBranch } = versionControl;
  if (!changes || !currentBranch || !pushBranch)
    throw new Error(
      "your versionControl cannot push a round: it needs changes, currentBranch and pushBranch, as git() from @maturity-score/git has",
    );
  // A round that cannot end in a pull request is not played at all.
  await pullRequests.ready?.();
  // The round goes on its own branch: other work would ride along, or block the switch.
  const before = await changes();
  if (before !== "")
    throw new Error(`your working tree has changes, so nothing was done:

${before}

Put them aside, then run it again:
  git stash --include-untracked   # keep them, and get them back with: git stash pop`);

  const board = await play();
  if ((await changes()) === "") return undefined;

  const message = versionControl.commitMessage(board);
  const base = await currentBranch();
  // The message may carry a body listing the level-ups: the title is its header alone.
  const says = { title: message.split("\n")[0] ?? message, body: bodyOf(board, folder) };
  const left = await pullRequests.findOpen?.({ base, isRound });
  if (left) {
    await pushBranch({ branch: left.head, message, paths: [folder], replace: true });
    return left.update(says);
  }
  const head = branchName(now);
  await pushBranch({ branch: head, message, paths: [folder] });
  return pullRequests.open({ base, head, ...says });
};
