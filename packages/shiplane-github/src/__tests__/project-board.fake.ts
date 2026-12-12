import type { IssueRef, ServiceAdapter } from "shiplane/plugin";
import { issueName } from "shiplane/plugin";

import type {
  BoardIssue,
  MentioningPr,
  ProjectBoardPort,
  StatusOption,
  StatusOptionInput,
} from "../project-board.port";

interface BoardState {
  options: StatusOption[];
  /** `owner/name#123` → whether it is open, and its Status option id. */
  issues: Record<string, { open: boolean; status: string | null; issueStatus?: string | null }>;
  /** `owner/name#123` → the pull requests naming it. */
  naming: Record<string, MentioningPr[]>;
}

/** A project in memory: it records each write, as `move owner/name#1 to <id>` or `close …`. */
export const projectBoardFake = (seed: Partial<BoardState> = {}) => {
  const state: BoardState = { options: [], issues: {}, naming: {}, ...seed };
  const writes: string[] = [];
  let created = 0;
  const port: ProjectBoardPort = {
    statuses: () => Promise.resolve(state.options.map((option) => ({ ...option }))),
    writeStatuses: (options: readonly StatusOptionInput[]) => {
      state.options = options.map(({ id, ...rest }) => ({ id: id ?? `new-${++created}`, ...rest }));
      writes.push(`write ${state.options.map(({ id, name }) => `${id}=${name}`).join(", ")}`);
      return Promise.resolve();
    },
    issues: (refs: readonly IssueRef[]) =>
      Promise.resolve(
        refs.map((issue): BoardIssue => {
          const found = state.issues[issueName(issue)];
          return {
            issue,
            open: found?.open ?? true,
            status: found?.status ?? null,
            issueStatus: found?.issueStatus ?? null,
          };
        }),
      ),
    move: (issue, status) => {
      writes.push(`move ${issueName(issue)} to ${status}`);
      state.issues[issueName(issue)] = { open: true, status };
      return Promise.resolve();
    },
    setIssueStatus: (issue, name) => {
      writes.push(`status ${issueName(issue)} ${name}`);
      return Promise.resolve();
    },
    close: (issue) => {
      writes.push(`close ${issueName(issue)}`);
      return Promise.resolve();
    },
    pullRequestsNaming: (issue) => Promise.resolve(state.naming[issueName(issue)] ?? []),
  };
  const adapter: ServiceAdapter<ProjectBoardPort> = { name: "fake", create: () => port };
  return { adapter, port, state, writes };
};
