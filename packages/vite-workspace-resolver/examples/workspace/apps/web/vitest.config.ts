// apps/web/vitest.config.ts: tests in this app import the workspace's packages by name.
import path from "node:path";
import { workspaceExports } from "vite-workspace-resolver";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    workspaceExports(path.resolve(import.meta.dirname, "../.."), {
      groups: ["packages", "tooling", "apps"],
    }),
  ],
});
