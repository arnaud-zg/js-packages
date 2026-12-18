#!/usr/bin/env node
// `maturity-score`: plays the game of the current folder. `--message` prints only the commit message.
// `maturity-score setup`: writes the config when there is none, and prints the table for a README.
// `maturity-score pr`: plays a round and opens a pull request of its folder alone.
import type { Board } from "./ports/output.port";
import { badgeText } from "./adapters/outputs/badge-svg.output";
import { legend } from "./adapters/outputs/leaderboard.output";
import { contextFor, loadGame, playGame, pullRequestIn } from "./main";
import { setUp } from "./setup";

const show = (board: Board) => {
  const pad = Math.max(...board.rows.map((row) => row.id.length));
  const lines = board.rows.map((row) => {
    const [level, progress] = badgeText(row);
    const up = row.standing.levelledUp ? " 🎉" : "";
    const why = row.standing.next ? `\n${" ".repeat(pad + 2)}└ ${row.standing.next.evidence}` : "";
    return `${row.id.padEnd(pad)}  ${level}${up}  ${progress}${why}`;
  });
  return `🏆 Maturity, ${board.playedAt.slice(0, 10)}\n${legend(board)}\n\n${lines.join("\n")}`;
};

try {
  if (process.argv[2] === "setup") {
    const { created, board, table } = await setUp(process.cwd());
    const wrote = created ? "Wrote maturity-score.config.ts: your levels and quests.\n\n" : "";
    process.stdout.write(`${wrote}${show(board)}\n\nPaste this in your README:\n\n${table}\n`);
  } else if (process.argv[2] === "pr") {
    const url = await pullRequestIn(process.cwd());
    process.stdout.write(`${url ?? "The board did not change: no pull request."}\n`);
  } else {
    const cwd = process.cwd();
    const game = await loadGame(cwd);
    const context = contextFor(cwd, game);
    const board = await playGame(cwd, game, context);
    process.stdout.write(
      `${process.argv.includes("--message") ? context.versionControl.commitMessage(board) : show(board)}\n`,
    );
  }
} catch (error) {
  console.error(`maturity-score: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
