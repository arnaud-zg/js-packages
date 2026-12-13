import path from "node:path";
import { describe, expect, it } from "vitest";

import type { WorkspaceExportsPlugin } from "../workspaceExports";
import config from "../../examples/workspace/apps/web/vitest.config";

const workspace = path.resolve(import.meta.dirname, "../../examples/workspace");

const isWorkspaceExports = (entry: unknown): entry is WorkspaceExportsPlugin =>
  typeof entry === "object" &&
  entry !== null &&
  "name" in entry &&
  entry.name === "workspace-exports";

const resolveId = (source: string): string | null => {
  const plugin = config.plugins?.find(isWorkspaceExports);
  if (!isWorkspaceExports(plugin)) {
    throw new Error("the example config holds no workspace-exports plugin");
  }
  return plugin.resolveId(source);
};

describe("the example workspace the docs show", () => {
  it("given examples/workspace/apps/web/vitest.config.ts, when a test imports an exports subpath, then it resolves to that file", () => {
    expect(resolveId("@acme/sse/core")).toBe(path.join(workspace, "packages/sse/src/core.ts"));
  });

  it("given the example config, when a test imports a file under src/ no export names, then it resolves to that file", () => {
    expect(resolveId("@acme/theme/src/config")).toBe(
      path.join(workspace, "packages/theme/src/config.ts"),
    );
  });

  it("given the example's groups, when a test imports a package under tooling/, then it resolves", () => {
    expect(resolveId("@acme/tokens")).toBe(path.join(workspace, "tooling/tokens/src/index.ts"));
  });

  it("given the example config, when a test imports a package outside the workspace, then it is left to Vite", () => {
    expect(resolveId("react")).toBeNull();
  });
});
