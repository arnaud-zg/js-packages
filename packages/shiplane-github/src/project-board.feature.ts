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

import type { BoardMove, ProjectBoardOptions } from "./project-board.options";
import type { ProjectBoardPort, StatusOption } from "./project-board.port";
import { pullRequestNumbers, relatedIssues } from "./issues";
import { statusPlan } from "./project-board.statuses";

/** The variable the board command reads its options from, so the command line stays short. */
export const BOARD_OPTIONS_VARIABLE = "SHIPLANE_PROJECT_BOARD";
export const BOARD_COMMAND = "shiplane-project-board";

export interface ProjectBoardFeatureOptions extends ProjectBoardOptions {
  /** Where the pull requests live, and their release comments. */
  codeHost: ServiceAdapter<CodeHostPort>;
  /** Where the tags are, to find the version a ship follows. */
  sourceControl: ServiceAdapter<SourceControlPort>;
  /** The project itself. */
  project: ServiceAdapter<ProjectBoardPort>;
  /** Whether nothing here can write the project, such as a CI runner without a project token: it then does nothing. */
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
  for (const { unit, tag } of picked) {
    const from = previousTag({
      tags,
      unit: unit.name,
      version: unit.version,
      format: context.tagFormat,
    });
    if (!from) continue;
    const subjects = await context.subjectsReaching(unit, from, tag);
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
  project,
  onRunner = false,
  ...options
}: ProjectBoardFeatureOptions): Feature => {
  const { board, onMismatch, statuses, onShip } = options;
  const wanted = Object.values(statuses);
  const labelOf = (key: string) => statuses[key]?.label ?? key;
  const boardCommand = (verb: "check" | "sync") => ({
    command: BOARD_COMMAND,
    args: [verb],
    env: { [BOARD_OPTIONS_VARIABLE]: JSON.stringify({ board, statuses }) },
  });
  const boardRequirement: Requirement = {
    label: `${board} statuses match the config`,
    check: boardCommand("check"),
    fix: boardCommand("sync"),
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
    if (!target) return [];
    const from = new Set(
      [move.from ?? []].flat().flatMap((key) => statusOf(current, labelOf(key))?.id ?? []),
    );
    const followUps: FollowUp[] = [];
    for (const { issue, open, status } of await boardPort.issues(issues)) {
      if (!open || status === target.id) continue;
      if (move.from && (status === null || !from.has(status))) continue;
      if (
        move.close &&
        !(await everyPullRequestLive(boardPort, host, issue, numbers, environment))
      ) {
        continue;
      }
      followUps.push({
        label: `${issueName(issue)} to ${target.name}${move.close ? ", closed" : ""}`,
        run: async () => {
          await boardPort.move(issue, target.id);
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
            ...(onMismatch === "block" ? [boardRequirement] : []),
          ],
    afterShip: async (context, shipped) => {
      if (onRunner) return [];
      const followUps: FollowUp[] = [];
      if (onMismatch === "warn") {
        const { changes } = statusPlan(await context.open(project).statuses(), wanted);
        if (changes.length > 0) {
          followUps.push({
            label: `${board} statuses differ from the config (${changes.join("; ")}): run ${BOARD_COMMAND} sync`,
            run: () => Promise.resolve(),
          });
        }
      }
      for (const [environment, move] of Object.entries(onShip)) {
        const picked = shipped.filter((ship) => ship.environment === environment);
        if (picked.length > 0)
          followUps.push(...(await movesFor(context, environment, move, picked)));
      }
      return followUps;
    },
  };
};
