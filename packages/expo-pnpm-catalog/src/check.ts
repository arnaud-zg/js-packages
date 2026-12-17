import { execSync } from "child_process";
import path from "path";

import type { CatalogPaths, ExtraPackages } from "./catalogUtils";
import type { ExpoAppManifest } from "./expoAppManifest";
import type { ExpoAppManifestFile } from "./expoAppManifest.ports";
import type { InterruptGuard } from "./interruptGuard";
import type { DryRunRow, ExtraOnlyPackage } from "./printer";
import { isCatalogRef } from "./catalogUtils";
import { createCatalogWorkspaceFile } from "./catalogWorkspace.adapter";
import { createExpoAppManifestFile } from "./expoAppManifest.adapter";
import { ExpoManifestResolver } from "./expoManifestResolver";
import {
  printBlankLine,
  printDoctorResult,
  printDryRunTable,
  printScanHeader,
  printSeparator,
  startDimSpinner,
} from "./printer";
import { processSignals } from "./processSignals.adapter";
import { WorkspaceCatalogScanner } from "./workspaceCatalogScanner";

export type CheckOptions = {
  dryRun: boolean;
  /** Restores the Expo app's package.json if the run is interrupted; process signals by default. */
  interrupts?: InterruptGuard;
};

type PackageOrigin = {
  packageName: string;
  extra: ExtraPackages;
  manifest: ExpoAppManifest;
};

function isExtraOnly({ packageName, extra, manifest }: PackageOrigin): boolean {
  const allDeps = { ...manifest.data.dependencies, ...manifest.data.devDependencies };
  const isDeclaredInApp = packageName in allDeps && isCatalogRef(allDeps[packageName] ?? "");
  return packageName in extra.versions && !isDeclaredInApp;
}

function resolveSource({ appLabel, ...origin }: PackageOrigin & { appLabel: string }): string {
  return isExtraOnly(origin)
    ? (origin.extra.byPackage[origin.packageName] ?? []).join(", ")
    : appLabel;
}

function extraOnlyPackages({
  extra,
  manifest,
}: Omit<PackageOrigin, "packageName">): ExtraOnlyPackage[] {
  return Object.keys(extra.byPackage)
    .filter((packageName) => isExtraOnly({ packageName, extra, manifest }))
    .map((packageName) => ({ name: packageName, usedBy: extra.byPackage[packageName] ?? [] }));
}

type DryRunTable = Omit<PackageOrigin, "packageName"> & {
  resolvedDeps: Record<string, string>;
  appLabel: string;
};

function dryRunRows({ resolvedDeps, ...context }: DryRunTable): DryRunRow[] {
  return Object.entries(resolvedDeps)
    .filter(([, version]) => !isCatalogRef(version))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([packageName, version]) => ({
      name: packageName,
      version,
      source: resolveSource({ packageName, ...context }),
    }));
}

type DoctorRun<Result> = {
  manifestFile: ExpoAppManifestFile;
  resolved: ExpoAppManifest;
  interrupts: InterruptGuard;
  /** Runs while the app's package.json holds the resolved versions. */
  ask: () => Result;
};

export function expoDoctorPasses(appDir: string, env: Record<string, string> = {}): boolean {
  try {
    execSync("npx expo-doctor", {
      cwd: appDir,
      stdio: "inherit",
      env: { ...process.env, APP_VARIANT: "development", ...env },
    });
    return true;
  } catch {
    return false;
  }
}

export function runExpoDoctor<Result>({
  manifestFile,
  resolved,
  interrupts,
  ask,
}: DoctorRun<Result>): Result {
  const spinner = startDimSpinner("Starting expo-doctor...");

  return interrupts.run({
    onInterrupt: () => manifestFile.restore(),
    work: () => {
      try {
        manifestFile.write(resolved);
        spinner.stop();
        printSeparator();
        return ask();
      } finally {
        spinner.stop();
        manifestFile.restore();
      }
    },
  });
}

/** The app's package.json with every catalog version filled in, and where each came from. */
export function resolveManifest(paths: CatalogPaths) {
  const workspace = createCatalogWorkspaceFile(paths.workspaceYamlPath).load();
  const manifestFile = createExpoAppManifestFile(paths.packageJsonPath);
  const manifest = manifestFile.load();
  const scanner = new WorkspaceCatalogScanner(paths.rootDir, workspace.getWorkspaceDirs());

  const appLabel = path.relative(paths.rootDir, paths.appDir) || ".";
  const extra = scanner.scan(workspace.getAllCatalogVersions(), paths.packageJsonPath);
  const resolved = ExpoManifestResolver.from(manifest)
    .withCatalogResolution(workspace)
    .mergeExtraPackages(extra.versions)
    .build();
  return { manifestFile, manifest, appLabel, extra, resolved };
}

export function runCheck(paths: CatalogPaths, options: CheckOptions): boolean {
  printBlankLine();

  const { manifestFile, manifest, appLabel, extra, resolved } = resolveManifest(paths);

  printScanHeader({
    appCount: manifest.catalogPackages().size,
    extraOnly: extraOnlyPackages({ extra, manifest }),
    isDryRun: options.dryRun,
    appLabel,
  });
  printBlankLine();

  if (options.dryRun) {
    printDryRunTable(
      dryRunRows({ extra, manifest, resolvedDeps: resolved.data.dependencies ?? {}, appLabel }),
    );
    return true;
  }

  const passed = runExpoDoctor({
    manifestFile,
    resolved,
    interrupts: options.interrupts ?? processSignals,
    ask: () => expoDoctorPasses(paths.appDir),
  });
  printDoctorResult(passed);
  printBlankLine();
  return passed;
}
