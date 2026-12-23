#!/usr/bin/env node
// `maturity-score`: plays the game of the current folder. `--message` prints only the commit message.
// `maturity-score setup`: writes the config when there is none, and prints the table for a README,
// then offers to refresh the badges on a schedule where the config's pull requests can.
// `maturity-score pr`: plays a round and opens a pull request of its folder alone.
import type { Board } from "./ports/output.port";
import { badgeText } from "./adapters/outputs/badge-svg.output";
import { legend } from "./adapters/outputs/leaderboard.output";
import { askInTerminal, canAsk } from "./adapters/terminal/ask";
import { contextFor, loadGame, offerScheduleIn, playGame, pullRequestIn } from "./main";
import { setUp } from "./setup";

const show = (board: Board, now: Date) => {
  const changed = board.playedAt === now.toISOString() ? "" : "nothing new since ";
  const pad = Math.max(...board.rows.map((row) => row.id.length));
  const lines = board.rows.map((row) => {
    const [level, progress] = badgeText(row);
    const up = row.standing.levelledUp ? " 🎉" : "";
    const why = row.standing.next ? `\n${" ".repeat(pad + 2)}└ ${row.standing.next.evidence}` : "";
    return `${row.id.padEnd(pad)}  ${level}${up}  ${progress}${why}`;
  });
  return `🏆 Maturity, ${changed}${board.playedAt.slice(0, 10)}\n${legend(board)}\n\n${lines.join("\n")}`;
};

try {
  const now = new Date();
  if (process.argv[2] === "setup") {
    const { created, board, table } = await setUp(process.cwd(), { now });
    const wrote = created ? "Wrote maturity-score.config.ts: your levels and quests.\n\n" : "";
    process.stdout.write(`${wrote}${show(board, now)}\n\nPaste this in your README:\n\n${table}\n`);
    const scheduled = canAsk()
      ? await offerScheduleIn(process.cwd(), (question) => askInTerminal(`\n${question}`))
      : undefined;
    if (scheduled !== undefined) process.stdout.write(`${scheduled}\n`);
  } else if (process.argv[2] === "pr") {
    const url = await pullRequestIn(process.cwd(), { now });
    process.stdout.write(`${url ?? "No quest was met or lost: no pull request."}\n`);
  } else {
    const cwd = process.cwd();
    const game = await loadGame(cwd);
    const context = contextFor(cwd, game, now);
    const board = await playGame(cwd, game, context);
    process.stdout.write(
      `${process.argv.includes("--message") ? context.versionControl.commitMessage(board) : show(board, now)}\n`,
    );
  }
} catch (error) {
  console.error(`maturity-score: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
