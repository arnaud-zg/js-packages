#!/usr/bin/env node
// `maturity`: plays the game of the current folder. `--message` prints only the commit message.
import type { Board } from "./ports/output.port";
import { badgeText } from "./adapters/outputs/badge-svg.output";
import { legend } from "./adapters/outputs/leaderboard.output";
import { commitMessage } from "./application/play";
import { playIn } from "./main";

const args = process.argv.slice(2);
const flag = (name: string) => args.indexOf(name);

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
  const at = flag("--config");
  const board = await playIn(process.cwd(), at === -1 ? {} : { config: args[at + 1] });
  process.stdout.write(`${flag("--message") === -1 ? show(board) : commitMessage(board)}\n`);
} catch (error) {
  console.error(`maturity: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
