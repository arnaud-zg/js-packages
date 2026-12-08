// What a config imports. It grows with each part of the game.
export { defineGame } from "./application/define-game";
export type { Game, Level, StartLevel } from "./application/define-game";
export { workspacePackages } from "./adapters/subjects/workspace-packages.source";
export type { WorkspacePackagesOptions } from "./adapters/subjects/workspace-packages.source";
export { version } from "./adapters/quests/version.quest";
export { listed } from "./adapters/quests/listed.quest";
export { badgeSvg } from "./adapters/outputs/badge-svg.output";
export { leaderboard } from "./adapters/outputs/leaderboard.output";
