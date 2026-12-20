// What a config imports: the game, and the adapters that need no provider.
export { defineGame } from "./application/define-game";
export type { Game, Level, StartLevel } from "./application/define-game";
export { workspacePackages } from "./adapters/subjects/workspace-packages.source";
export type { WorkspacePackagesOptions } from "./adapters/subjects/workspace-packages.source";
export { version } from "./adapters/quests/version.quest";
export { listed } from "./adapters/quests/listed.quest";
export { worksFromReadme } from "./adapters/quests/works-from-readme.quest";
export { saysWhereItRuns } from "./adapters/quests/says-where-it-runs.quest";
export { badgePalettes, badgeSvg } from "./adapters/outputs/badge-svg.output";
export type { BadgeColors, BadgeOptions, BadgePalette } from "./adapters/outputs/badge-svg.output";
export { leaderboard } from "./adapters/outputs/leaderboard.output";
export { levelsFrom, playIn } from "./main";
