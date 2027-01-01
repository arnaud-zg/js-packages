import type { ReleasePath, ReleaseStep } from "./releasePath";

/**
 * The ready-made paths a config asks for by name, each named after what it gives. To add one, add an
 * entry: the checks, the schema and the YAML reference read this table. Each step has `autoRelease`;
 * a path written as a list has not.
 */
export const RELEASE_PATH_PRESETS = {
  /** Test versions when a change deserves them, then users: for packages. */
  "early-access": [
    { name: "nightly", optional: true, autoRelease: true },
    { name: "alpha", optional: true, autoRelease: true },
    { name: "beta", optional: true, autoRelease: true },
    { name: "rc", optional: true, autoRelease: true },
    { name: "production", autoRelease: true },
  ],
  /** Every version is checked on preview first, then the same one goes to users: for apps. */
  "preview-first": [
    { name: "preview", autoRelease: true },
    { name: "production", autoRelease: true },
  ],
  /** Straight to users. */
  "straight-to-production": [{ name: "production", autoRelease: true }],
} as const satisfies Record<string, ReleasePath>;

type Presets = typeof RELEASE_PATH_PRESETS;

export type ReleasePathPresetName = keyof Presets;

/** What a step of a preset takes: the keys to replace, or `false` to leave the step out. */
type StepChange = false | Omit<Exclude<ReleaseStep, string>, "name">;

/** A preset with changes, by step: a step not named in `steps` stays as the preset says. */
export type ReleasePathFromPreset = {
  [Name in ReleasePathPresetName]: {
    preset: Name;
    steps?: { readonly [Step in Presets[Name][number]["name"]]?: StepChange };
  };
}[ReleasePathPresetName];

export const RELEASE_PATH_PRESET_NAMES = Object.keys(
  RELEASE_PATH_PRESETS,
) as ReleasePathPresetName[];
