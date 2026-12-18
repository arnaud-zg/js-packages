// What a config imports: the game, and the adapters that need no provider.
export { defineGame } from "./application/define-game";
export type { Game, Level, StartLevel } from "./application/define-game";
export { workspacePackages } from "./adapters/subjects/workspace-packages.source";
export type { WorkspacePackagesOptions } from "./adapters/subjects/workspace-packages.source";
export { version } from "./adapters/quests/version.quest";
export { listed } from "./adapters/quests/listed.quest";
export { badgeSvg } from "./adapters/outputs/badge-svg.output";
export { leaderboard } from "./adapters/outputs/leaderboard.output";
export { conventionalCommit } from "./adapters/messages/conventional-commit.message";
export type { ConventionalCommitOptions } from "./adapters/messages/conventional-commit.message";
export type { CommitMessage } from "./ports/commit-message.port";
export { playIn } from "./main";
