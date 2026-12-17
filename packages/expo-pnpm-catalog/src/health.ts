import type { DecisionLevels, Quest } from "maturity-score/decide";
import { decide, nodeContext } from "maturity-score/decide";

import type { CatalogPaths } from "./catalogUtils";
import type { InterruptGuard } from "./interruptGuard";
import { expoDoctorPasses, resolveManifest, runExpoDoctor } from "./check";
import { printBlankLine, printHealth } from "./printer";
import { processSignals } from "./processSignals.adapter";

/** From the worst to the best. */
export const HEALTH_STATES = ["needs-repair", "out-of-sync", "all-green"] as const;
export type HealthState = (typeof HEALTH_STATES)[number];

export type HealthOptions = {
  /** The least the app must reach to pass; "all-green" by default. */
  require?: HealthState;
  /** Restores the Expo app's package.json if the run is interrupted; process signals by default. */
  interrupts?: InterruptGuard;
};

export type Health = { state: HealthState; passed: boolean };

/** What expo-doctor answered: about everything, and about everything but the versions. */
type DoctorAnswers = { everything: boolean; allButVersions: boolean };

const quest = (
  check: (answers: DoctorAnswers) => boolean,
  missing: string,
): Quest<DoctorAnswers> => ({
  check: (answers) => {
    const met = check(answers);
    return Promise.resolve({ met, evidence: met ? "expo-doctor passes" : missing });
  },
});

const LEVELS: DecisionLevels<DoctorAnswers> = [
  { name: "needs-repair" },
  {
    name: "out-of-sync",
    quests: {
      "Nothing to repair": quest(
        ({ allButVersions }) => allButVersions,
        "expo-doctor found more than versions, which sync cannot fix",
      ),
    },
  },
  {
    name: "all-green",
    quests: {
      "Versions in sync": quest(
        ({ everything }) => everything,
        "only versions differ from what the Expo SDK wants",
      ),
    },
  },
];

/** Asks expo-doctor again without its version check, only when it failed with it. */
function askDoctor(appDir: string): DoctorAnswers {
  const everything = expoDoctorPasses(appDir);
  const allButVersions =
    everything || expoDoctorPasses(appDir, { EXPO_DOCTOR_SKIP_DEPENDENCY_VERSION_CHECK: "1" });
  return { everything, allButVersions };
}

export async function runHealth(
  paths: CatalogPaths,
  { require = "all-green", interrupts = processSignals }: HealthOptions = {},
): Promise<Health> {
  printBlankLine();
  const { manifestFile, resolved } = resolveManifest(paths);
  const answers = runExpoDoctor({
    manifestFile,
    resolved,
    interrupts,
    ask: () => askDoctor(paths.appDir),
  });

  const { level, next } = await decide({
    levels: LEVELS,
    about: answers,
    context: nodeContext(paths.appDir),
  });
  const state = HEALTH_STATES[level] ?? "needs-repair";
  const passed = level >= HEALTH_STATES.indexOf(require);
  printHealth({ state, why: next?.evidence, passed, require });
  return { state, passed };
}
