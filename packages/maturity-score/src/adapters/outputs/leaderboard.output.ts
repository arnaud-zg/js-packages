import type { Board, Output } from "../../ports/output.port";
import { xpBar } from "../../domain/game";

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");

/** The levels in a line: `🥚 Egg → 🐣 Hatchling (release 1.0.0) → 🦅 Ready to fly`. */
export const legend = (board: Board) =>
  board.levels
    .map((level) => `${level.icon} ${level.name}${level.hint ? ` (${level.hint})` : ""}`)
    .join(" → ");

/** The board as Markdown: one row per subject, ranked, each quest under a fold. */
export const leaderboardMarkdown = (board: Board): string => {
  const rows = board.rows.map((row) => {
    const { reached: level, xp, of, next, levelledUp } = row.standing;
    return `| ${cell(row.id)} | ${level.icon} ${level.name}${levelledUp ? " 🎉" : ""} | ${of === 0 ? "top" : `${xpBar(xp, of)} ${xp}/${of}`} | ${next ? cell(`${next.quest}: ${next.evidence}`) : "–"} |`;
  });
  const details = board.rows.map((row) => {
    const quests = board.levels.flatMap((level) =>
      level.quests.map((quest) => {
        const result = row.results[quest];
        const mark = result?.met ? "✅" : "⬜";
        return `- ${mark} ${level.icon} **${quest}**: ${result?.evidence ?? "not checked"}${result?.stale ? " ⚠️" : ""}`;
      }),
    );
    return `<details><summary>${row.id}</summary>\n\n${quests.join("\n")}\n\n</details>`;
  });
  return `# 🏆 Maturity leaderboard

Played on ${board.playedAt.slice(0, 10)} by \`pnpm maturity-score\`. Edit \`maturity-score.config.ts\`, not this file.

${legend(board)}

| Subject | Level | XP | Next quest |
| ------- | ----- | -- | ---------- |
${rows.join("\n")}

## Quests

${details.join("\n\n")}
`;
};

/** `<folder>/README.md`: GitHub shows it when the folder opens. */
export const leaderboard =
  (): Output =>
  async (board, { write }) =>
    write("README.md", leaderboardMarkdown(board));
