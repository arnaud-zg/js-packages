import type { IssueRef, LinkedPr } from "shiplane/plugin";

/** GitHub's eight colors for a single-select option. */
export const STATUS_COLORS = [
  "gray",
  "blue",
  "green",
  "yellow",
  "orange",
  "red",
  "pink",
  "purple",
] as const;

export type StatusColor = (typeof STATUS_COLORS)[number];

/** One option of the project's Status field, as GitHub holds it. */
export interface StatusOption {
  id: string;
  name: string;
  color: StatusColor;
  description: string;
}

/** An option to write: with its id it is kept, without one it is created. */
export interface StatusOptionInput {
  id?: string;
  name: string;
  color: StatusColor;
  description: string;
}

/** An issue as the board sees it: open or not, and the Status option its item holds. */
export interface BoardIssue {
  issue: IssueRef;
  open: boolean;
  /** The option id, or null when the issue is not on the board or has no status. */
  status: string | null;
  /** GitHub's own status of the issue, by name, or null when it has none. */
  issueStatus: string | null;
}

/** A pull request that names an issue, merged or not. */
export interface MentioningPr extends LinkedPr {
  merged: boolean;
}

/** A GitHub project, through its Status field. */
export interface ProjectBoardPort {
  /** The Status field's options, in board order. */
  statuses: () => Promise<StatusOption[]>;
  /** Writes the whole option list, in order: an option with its id keeps it. */
  writeStatuses: (options: readonly StatusOptionInput[]) => Promise<void>;
  /** Each issue, in the order asked. */
  issues: (refs: readonly IssueRef[]) => Promise<BoardIssue[]>;
  /** Sets the issue's Status, adding it to the board first when it is not there. */
  move: (issue: IssueRef, status: string) => Promise<void>;
  /** Sets GitHub's own status of the issue, such as `In review`, by its name. */
  setIssueStatus: (issue: IssueRef, name: string) => Promise<void>;
  close: (issue: IssueRef) => Promise<void>;
  /** The pull requests whose text names the issue. */
  pullRequestsNaming: (issue: IssueRef) => Promise<MentioningPr[]>;
}
