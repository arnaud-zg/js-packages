#!/usr/bin/env node
// Refreshes the maturity board without a release: `pnpm maturity-score:pr` plays a round on the
// latest main, commits `.maturity-score/` alone on its own branch, and opens a pull request that a
// person merges. A release PR still plays its own round, as before.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (command, args, env = process.env) =>
  execFileSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env,
    stdio: ["ignore", "pipe", "inherit"],
  }).trimEnd();
const run = (command, args) => execFileSync(command, args, { cwd: root, stdio: "inherit" });

// It switches branch: staged, unstaged or untracked changes would ride along, or block the switch.
const changes = read("git", ["status", "--porcelain"]);
if (changes !== "") {
  console.error(`maturity-score:pr: your working tree has changes, so nothing was done:

${changes}

Put them aside, then run it again:
  git stash --include-untracked   # keep them, and get them back with: git stash pop
  git restore --staged --worktree . && git clean -fd   # or drop them for good`);
  process.exit(1);
}

// The time down to the second keeps each run's branch its own, so a day can hold several rounds.
const branch = `chore/maturity-score-${new Date()
  .toISOString()
  .slice(0, 19)
  .replace("T", "-")
  .replaceAll(":", "")}`;
// The GitHub quests need a token: GitHub allows 60 requests an hour without one, and no code search.
const env = { ...process.env, GH_TOKEN: process.env.GH_TOKEN ?? read("gh", ["auth", "token"]) };

run("git", ["fetch", "origin", "main", "--tags"]);
run("git", ["switch", "-c", branch, "origin/main"]);
let opened = false;
try {
  run("pnpm", ["install", "--frozen-lockfile"]);
  run("pnpm", ["build"]);
  const message = read("pnpm", ["-s", "maturity-score", "--message"], env);
  if (read("git", ["status", "--porcelain", "--", ".maturity-score"]) === "") {
    console.info("The board did not change: no pull request.");
  } else {
    run("git", ["add", "--", ".maturity-score"]);
    run("git", ["commit", "-m", message, "--", ".maturity-score"]);
    run("git", ["push", "-u", "origin", branch]);
    const board = fs.readFileSync(path.join(root, ".maturity-score/README.md"), "utf8");
    const table = board
      .split("\n")
      .filter((line) => line.startsWith("|"))
      .join("\n");
    const body = `The maturity board, played on the latest main without a release. Only \`.maturity-score/\` changes: merge it by hand.\n\n${table}\n`;
    run("gh", [
      "pr",
      "create",
      "--base",
      "main",
      "--head",
      branch,
      "--title",
      // The message may carry a body listing the level-ups: the title is its header alone.
      message.split("\n")[0],
      "--body",
      body,
    ]);
    opened = true;
  }
} finally {
  // A round that failed half way leaves files behind: drop them, or the switch carries them along.
  if (!opened) run("git", ["restore", "--staged", "--worktree", "--", ".maturity-score"]);
  if (!opened) run("git", ["clean", "-fdq", "--", ".maturity-score"]);
  run("git", ["switch", "-"]);
  if (!opened) run("git", ["branch", "-D", branch]);
}
