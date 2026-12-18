import type { CommitMessage } from "../../ports/commit-message.port";

export interface ConventionalCommitOptions {
  /** Default `chore`. */
  type?: string;
  /** Default `maturity`; `""` leaves the scope out. */
  scope?: string;
  /** The longest header, in UTF-16 units as commitlint counts them. Default 100, commitlint's. */
  headerMax?: number;
}

/**
 * A Conventional Commits message: `chore(maturity): shiplane reached Hatchling 🐣`, or
 * `chore(maturity): play a round` when nobody levelled up. When the level-ups do not fit in
 * `headerMax`, the header counts them and the body lists them, one a line.
 */
export const conventionalCommit =
  ({
    type = "chore",
    scope = "maturity",
    headerMax = 100,
  }: ConventionalCommitOptions = {}): CommitMessage =>
  (board) => {
    const header = (subject: string) => `${type}${scope === "" ? "" : `(${scope})`}: ${subject}`;
    const ups = board.rows
      .filter((row) => row.standing.levelledUp)
      .map(({ id, standing: { reached } }) => `${id} reached ${reached.name} ${reached.icon}`);
    if (ups.length === 0) return header("play a round");
    const all = header(ups.join(", "));
    if (all.length <= headerMax) return all;
    return `${header(`${ups.length} subject${ups.length === 1 ? "" : "s"} levelled up`)}\n\n${ups.map((up) => `- ${up}`).join("\n")}`;
  };
