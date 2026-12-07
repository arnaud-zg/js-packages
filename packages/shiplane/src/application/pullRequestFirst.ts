import type { Decision } from "../ports/delivery.port";
import type { ReleaseContext } from "./context";
import { confirm, fail, paint } from "./say";
import { openPrSteps, runSteps } from "./steps";
import { waitForMerge } from "./waitForMerge";

type PullRequest = Extract<Decision, { action: "pull-request" }>;

/**
 * A small PR a plugin needs merged before it ships, such as a version moving: branch,
 * write, commit, push, open, back to main, wait for the merge, pull. `declined` when the person
 * said no, or the PR was left waiting for approval.
 */
export const pullRequestFirst = async (
  context: ReleaseContext,
  request: PullRequest,
): Promise<"merged" | "declined" | "failed"> => {
  const { output, services } = context;
  if (!(await confirm(context, request.question))) {
    output.line(paint("dim", "  Not now."));
    return "declined";
  }
  const from = await services.sourceControl.defaultBranch();
  const pr = await openPrSteps(context, {
    branch: request.branch,
    from,
    label: "open the pull request",
    title: request.title,
    body: request.body,
    work: [
      {
        label: `commit "${request.title}"`,
        run: async () => {
          await request.write();
          for (const changeset of request.changesets) await services.versioning.write(changeset);
          await services.sourceControl.commit(
            await services.sourceControl.changedFiles(),
            request.title,
          );
        },
      },
    ],
  });
  if (!pr) return "failed";
  output.line();
  const outcome = await waitForMerge(context, pr);
  if (outcome === "closed") {
    fail(context, `#${pr.number} was closed without a merge`, "nothing shipped.", ["shiplane"]);
    return "failed";
  }
  if (outcome === "left") {
    output.line(paint("dim", `  Left #${pr.number} waiting. Run shiplane once it's merged.`));
    return "declined";
  }
  const pulled = await runSteps(context, [
    { label: `pull ${from}`, run: () => services.sourceControl.pull() },
  ]);
  return pulled ? "merged" : "failed";
};
