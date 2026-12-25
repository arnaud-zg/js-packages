import type {
  AfterShipContext,
  CodeHostPort,
  Feature,
  FollowUp,
  IssueRef,
  Requirement,
  ServiceAdapter,
  Shipped,
  SourceControlPort,
} from "shiplane/plugin";
import { issueName, previousTag } from "shiplane/plugin";

import type { BoardMove, ProjectBoardInput } from "./project-board.options";
import type { ProjectBoardPort, StatusOption } from "./project-board.port";
import { gitHubProject, PROJECT_TOKEN_VARIABLE } from "./github-project.adapter";
import { pullRequestNumbers, relatedIssues } from "./issues";
import { projectBoardOptions } from "./project-board.options";
import { statusPlan } from "./project-board.statuses";

export interface ProjectBoardFeatureOptions extends ProjectBoardInput {
  /** Where the pull requests live, and their release comments. */
  codeHost: ServiceAdapter<CodeHostPort>;
  /** Where the tags are, to find the version a ship follows. */
  sourceControl: ServiceAdapter<SourceControlPort>;
  /** The project itself: `board` on GitHub when unset. */
  project?: ServiceAdapter<ProjectBoardPort>;
  /**
   * Whether nothing here can write the project, so the feature does nothing. Unset, it is a GitHub
   * Actions runner without `SHIPLANE_PROJECT_TOKEN`: a runner's own token cannot write a project.
   */
  onRunner?: boolean;
}

const RELEASE_MARKER = /<!-- shiplane-release: \S+ (\S+) -->/g;

const liveOn = (comments: readonly string[], environment: string) =>
  comments.some((comment) =>
    [...comment.matchAll(RELEASE_MARKER)].some(([, on]) => on === environment),
  );

const sameIssue = (left: IssueRef, right: IssueRef) =>
  left.repository === right.repository && left.number === right.number;

/** The pull requests each shipped version holds, and the issues they relate to. */
const shippedIssues = async (
  codeHost: CodeHostPort,
  context: AfterShipContext,
  tags: ReadonlySet<string>,
  picked: readonly Shipped[],
) => {
  const numbers = new Set<number>();
  for (const { unit, tag, commit, since } of picked) {
    // Versions users skipped are new to them too: what they had says where it starts.
    const from =
      since ??
      previousTag({
        tags,
        unit: unit.name,
        version: unit.version,
        format: context.tagFormat,
      });
    if (!from) continue;
    // A try has no tag: its changes reach up to the commit it was published from.
    const subjects = await context.subjectsReaching(unit, from, commit ?? tag);
    for (const number of pullRequestNumbers(subjects)) numbers.add(number);
  }
  if (numbers.size === 0) return { numbers, issues: [] };
  const prs = await codeHost.pullRequests([...numbers].sort((left, right) => left - right));
  const issues: IssueRef[] = [];
  for (const issue of prs.flatMap(relatedIssues)) {
    if (!issues.some((known) => sameIssue(known, issue))) issues.push(issue);
  }
  return { numbers, issues };
};

/** Whether every pull request naming the issue is merged and live: in this ship, or told so. */
const everyPullRequestLive = async (
  board: ProjectBoardPort,
  codeHost: CodeHostPort,
  issue: IssueRef,
  shipped: ReadonlySet<number>,
  environment: string,
) => {
  const naming = (await board.pullRequestsNaming(issue)).filter((pr) =>
    relatedIssues(pr).some((related) => sameIssue(related, issue)),
  );
  if (naming.some(({ merged }) => !merged)) return false;
  const others = naming.filter(({ number }) => !shipped.has(number));
  if (others.length === 0) return true;
  const comments = await codeHost.comments(others);
  return comments.every((said) => liveOn(said, environment));
};

const statusOf = (options: readonly StatusOption[], label: string) =>
  options.find(({ name }) => name === label);

export const projectBoard = ({
  codeHost,
  sourceControl,
  project: given,
  onRunner = process.env.GITHUB_ACTIONS === "true" && !process.env[PROJECT_TOKEN_VARIABLE],
  ...options
}: ProjectBoardFeatureOptions): Feature => {
  const { board, statuses, onShip } = projectBoardOptions.parse(options);
  const project = given ?? gitHubProject({ board, token: process.env[PROJECT_TOKEN_VARIABLE] });
  const labelOf = (key: string) => statuses[key]?.label ?? key;
  const wanted = Object.values(statuses);
  // Checked and written by shiplane itself: nothing to install, nothing to pass along.
  const boardRequirement: Requirement = {
    label: `${board} has the statuses the config names`,
    check: {
      run: async (where) => statusPlan(await project.create(where).statuses(), wanted).changes,
    },
    fix: {
      label: `Create or update the statuses on ${board}`,
      run: async (where) => {
        const port = project.create(where);
        await port.writeStatuses(statusPlan(await port.statuses(), wanted).options);
      },
    },
    // A sync only writes the statuses the config names: a runner makes it with nobody to ask.
    fixAlone: true,
    // The board is a side effect: not ready, it is said and the release still ships.
    optional: true,
  };

  const movesFor = async (
    context: AfterShipContext,
    environment: string,
    move: BoardMove,
    picked: readonly Shipped[],
  ): Promise<FollowUp[]> => {
    const host = context.open(codeHost);
    const boardPort = context.open(project);
    const tags = await context.open(sourceControl).tags();
    const { numbers, issues } = await shippedIssues(host, context, tags, picked);
    if (issues.length === 0) return [];
    const current = await boardPort.statuses();
    const target = statusOf(current, labelOf(move.to));
    if (!target) {
      return [
        {
          label: `${board} has no ${labelOf(move.to)}: issues not moved`,
          run: () => Promise.reject(new Error("to fix it: shiplane doctor")),
        },
      ];
    }
    const from = new Set(
      [move.from ?? []].flat().flatMap((key) => statusOf(current, labelOf(key))?.id ?? []),
    );
    // The config lists statuses in progress order: a ship moves an issue forward, never back.
    const rank = (id: string | null) =>
      Object.values(statuses).findIndex(
        ({ label }) => label === current.find((option) => option.id === id)?.name,
      );
    const targetRank = rank(target.id);
    const followUps: FollowUp[] = [];
    // GitHub's own status the column gives its issues, set only where it differs.
    const issueStatus = statuses[move.to]?.issueStatus;
    for (const { issue, open, status, issueStatus: now } of await boardPort.issues(issues)) {
      if (!open) continue;
      const setStatus = issueStatus !== undefined && now !== issueStatus;
      // Already in the column: only its issue status is put in step.
      if (status === target.id) {
        if (setStatus) {
          followUps.push({
            label: `${issueName(issue)} ${issueStatus}`,
            run: () => boardPort.setIssueStatus(issue, issueStatus),
          });
        }
        continue;
      }
      if (move.from && (status === null || !from.has(status))) continue;
      if (rank(status) > targetRank) continue;
      if (
        move.close &&
        !(await everyPullRequestLive(boardPort, host, issue, numbers, environment))
      ) {
        continue;
      }
      followUps.push({
        label: `${issueName(issue)} to ${target.name}${setStatus ? `, ${issueStatus}` : ""}${move.close ? ", closed" : ""}`,
        run: async () => {
          await boardPort.move(issue, target.id);
          if (setStatus) await boardPort.setIssueStatus(issue, issueStatus);
          if (move.close) await boardPort.close(issue);
        },
      });
    }
    return followUps;
  };

  return {
    type: "feature",
    name: "project-board",
    adapters: [codeHost, sourceControl, project],
    options,
    check: ({ environments }) => {
      const unknown = Object.keys(onShip).find((name) => !environments.includes(name));
      return unknown === undefined
        ? null
        : `project-board onShip names ${unknown}: the release ships to ${environments.join(", ")}`;
    },
    requirements: () =>
      onRunner
        ? []
        : [
            ...(codeHost.requirements?.() ?? []),
            ...(project.requirements?.() ?? []),
            boardRequirement,
          ],
    afterShip: async (context, shipped) => {
      if (onRunner) {
        // Said where the run's log shows it, and only when this ship would have moved something.
        const would = shipped.some(({ environment }) => environment in onShip);
        return would
          ? [
              {
                label: `${board} not moved on this runner: ${PROJECT_TOKEN_VARIABLE} is not set`,
                run: () =>
                  Promise.reject(
                    new Error(
                      `to fix it: pass the workflow a ${PROJECT_TOKEN_VARIABLE} secret, a classic token with the project scope`,
                    ),
                  ),
              },
            ]
          : [];
      }
      const followUps: FollowUp[] = [];
      for (const [environment, move] of Object.entries(onShip)) {
        const picked = shipped.filter((ship) => ship.environment === environment);
        if (picked.length > 0)
          followUps.push(...(await movesFor(context, environment, move, picked)));
      }
      return followUps;
    },
  };
};
