#!/usr/bin/env node
// `maturity-score`: plays the game of the current folder. `--message` prints only the commit message.
import type { Board } from "./ports/output.port";
import { badgeText } from "./adapters/outputs/badge-svg.output";
import { legend } from "./adapters/outputs/leaderboard.output";
import { commitMessage } from "./application/play";
import { playIn } from "./main";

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
  const board = await playIn(process.cwd());
  process.stdout.write(
    `${process.argv.includes("--message") ? commitMessage(board) : show(board)}\n`,
  );
} catch (error) {
  console.error(`maturity-score: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
