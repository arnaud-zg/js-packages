// Checks an Expo app's catalog from code instead of the CLI: the same paths `--app-dir` builds.
import path from "node:path";
import type { CatalogPaths } from "expo-pnpm-catalog";
import { findWorkspaceRoot, runCheck } from "expo-pnpm-catalog";

export function catalogPaths(appDir: string): CatalogPaths {
  const rootDir = findWorkspaceRoot(appDir);
  return {
    appDir,
    rootDir,
    workspaceYamlPath: path.join(rootDir, "pnpm-workspace.yaml"),
    packageJsonPath: path.join(appDir, "package.json"),
  };
}

// `dryRun: true` lists the versions expo-doctor would get, and runs nothing.
export function previewCheck(appDir: string): boolean {
  return runCheck(catalogPaths(appDir), { dryRun: true });
}
