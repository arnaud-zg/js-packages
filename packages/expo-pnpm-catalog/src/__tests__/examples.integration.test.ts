import fs from "fs";
import path from "path";
import { stripVTControlCharacters } from "util";
import { afterEach, describe, expect, it, vi } from "vitest";

import { catalogPaths, previewCheck } from "../../examples/check-the-catalog";

// Checks examples/workspace/pnpm-workspace.yaml, its workspace/apps/expo and workspace/packages/ui.
const workspace = path.resolve(import.meta.dirname, "../../examples/workspace");
const appDir = path.join(workspace, "apps/expo");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the example workspace the docs show", () => {
  it("given examples/workspace, when its app's paths are built, then the root is the folder holding pnpm-workspace.yaml", () => {
    expect(catalogPaths(appDir)).toEqual({
      appDir,
      rootDir: workspace,
      workspaceYamlPath: path.join(workspace, "pnpm-workspace.yaml"),
      packageJsonPath: path.join(appDir, "package.json"),
    });
  });

  it("given examples/check-the-catalog, when previewed, then the app's and the sibling's catalog versions are listed and nothing is written", () => {
    const lines: string[] = [];
    vi.spyOn(console, "info").mockImplementation((...args: unknown[]) => {
      lines.push(stripVTControlCharacters(args.map(String).join(" ")));
    });
    const before = fs.readFileSync(path.join(appDir, "package.json"), "utf8");

    expect(previewCheck(appDir)).toBe(true);

    const output = lines.join("\n");
    expect(output).toMatch(/expo-camera\s+~17\.0\.10\s+apps\/expo/);
    expect(output).toMatch(/react-native-safe-area-context\s+~5\.6\.0\s+@acme\/ui/);
    expect(fs.readFileSync(path.join(appDir, "package.json"), "utf8")).toBe(before);
  });
});
