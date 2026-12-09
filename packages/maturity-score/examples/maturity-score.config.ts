// maturity-score.config.ts, at the repository root
import {
  badgeSvg,
  defineGame,
  leaderboard,
  listed,
  version,
  workspacePackages,
} from "maturity-score";

export default defineGame({
  subjects: workspacePackages(),
  levels: [
    { name: "Egg", icon: "🥚" },
    { name: "Hatchling", icon: "🐣", quests: { "Well explained": listed(["my-lib"]) } },
    { name: "Ready to fly", icon: "🦅", quests: { "Grown up": version({ atLeast: "1.0.0" }) } },
  ],
  outputs: [badgeSvg(), leaderboard()],
});
