import type { VersionControl } from "maturity-score/plugin";

export interface ConventionalCommitOptions {
  /** Default `chore`. */
  type?: string;
  /** Default `maturity`; `""` leaves the scope out. */
  scope?: string;
  /** The longest header, counted as commitlint counts it. Default `100`, commitlint's. */
  headerMax?: number;
}

/**
 * A Conventional Commits message for a round: `chore(maturity): shiplane reached Hatchling 🐣`, or
 * `chore(maturity): refresh the maturity badges` when nobody levelled up. When the level-ups do not fit in
 * `headerMax`, the header counts them and the body lists them, one a line.
 */
export const conventionalCommit =
  ({
    type = "chore",
    scope = "maturity",
    headerMax = 100,
  }: ConventionalCommitOptions = {}): VersionControl["commitMessage"] =>
  (board) => {
    const header = (subject: string) => `${type}${scope === "" ? "" : `(${scope})`}: ${subject}`;
    const ups = board.rows
      .filter((row) => row.standing.levelledUp)
      .map(({ id, standing: { reached } }) => `${id} reached ${reached.name} ${reached.icon}`);

    if (ups.length === 0) return header("refresh the maturity badges");
    const oneLine = header(ups.join(", "));
    if (oneLine.length <= headerMax) return oneLine;
    const count = `${ups.length} subject${ups.length === 1 ? "" : "s"} levelled up`;
    return `${header(count)}\n\n${ups.map((up) => `- ${up}`).join("\n")}`;
  };
